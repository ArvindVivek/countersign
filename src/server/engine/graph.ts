import { Annotation, END, START, StateGraph } from "@langchain/langgraph";
import { and, eq, inArray } from "drizzle-orm";
import { traceChain, trustedPhone } from "@/core/chain";
import { rankChecks } from "@/core/checks";
import { settle } from "@/core/settle";
import { CHANGES_CONTROL, type CaseStatus, type CheckId } from "@/core/types";
import { db } from "@/db/client";
import { cases, facts, journal, messages, orders, payments, tickets } from "@/db/schema";
import { CHECK_TEXT, EXPLANATION_TEXT, investigate } from "@/server/agents/investigator";
import { allowedPlans, planNext, type Plan } from "@/server/agents/planner";
import { readMessage } from "@/server/agents/reader";
import { report } from "@/server/agents/reporter";
import { wall, type Gap } from "@/server/agents/wall";
import { gateway } from "@/server/gateway";
import { verifier } from "@/server/gateway/verifier";
import { record } from "@/server/journal";
import { applyChange, rejectChange } from "./changes";
import { RECORD_CHECKS, runCheck, signalsFor } from "./checks";
import { blockingChange, openCase } from "./intake";
import { factsOf, getCase, isOpen, liveTicket, killTickets, load, nextBusinessDay, note, personWithRole, updateCase, usd, type Loaded } from "./store";

const last = <T>(init: () => T) => Annotation<T>({ reducer: (_, b) => b, default: init });
const State = Annotation.Root({
  ws: last(() => ""), messageId: last<string | null>(() => null), caseId: last<string | null>(() => null),
  /** Other cases this message opened. They run after this one. */
  alsoRun: last<string[]>(() => []),
  gaps: last<Gap[]>(() => []), done: last<CheckId[]>(() => []), left: last<CheckId[]>(() => []),
  ruleOff: last(() => false), ticketId: last<string | null>(() => null), statusBefore: last<CaseStatus | null>(() => null),
  next: last<"go" | "stop">(() => "go"),
});
type S = typeof State.State;
type Step = Partial<S>;

const KIND_TEXT = { bill: "a bill", bank_change: "a new bank account", contact_change: "new contact details", new_vendor: "a new vendor", payroll_change: "a new pay account" } as const;
const ACTION_TEXT = { pay: "Pay it", apply_change: "Make the change", hold: "Wait", check_more: "Get more proof", reject: "Reject it", escalate: "Ask a person" } as const;
const isChange = (s: Loaded) => CHANGES_CONTROL.includes(s.c.kind);

function standingGaps(s: Loaded): Gap[] {
  const gaps: Gap[] = [];
  if (!s.ownerId) return ["vendor_unknown"];
  if (s.vendor?.status === "frozen") gaps.push("vendor_frozen");
  if (s.c.kind === "bill") {
    if (!s.onFile) gaps.push("no_account_on_file");
    if (s.c.amountCents <= 0) gaps.push("amount_missing");
  } else {
    if (s.c.kind === "contact_change" ? !s.c.contactId : s.c.kind !== "new_vendor" && !s.c.accountId) gaps.push("details_missing");
    if (!trustedPhone(s.ownerId, s.contacts)) gaps.push("no_trusted_number");
  }
  return gaps;
}
function viewOf(s: Loaded, gaps: Gap[], left: CheckId[]) {
  const via = s.evidence.find((e) => e.kind === "email" || e.kind === "portal_entry")?.contactId;
  return wall({
    claim: s.claim, amountCents: s.c.amountCents, read: s.message?.read ?? null, evidence: s.evidence, signals: s.c.signals, checksLeft: left, ruling: s.c.rulingDetail,
    gaps: [...new Set([...standingGaps(s), ...gaps])], sender: !via ? "unknown" : traceChain(via, s.contacts).unbroken ? "trusted" : "unconfirmed",
  });
}

async function read(st: S): Promise<Step> {
  if (!st.messageId) return { statusBefore: (await getCase(st.ws, st.caseId!))?.status ?? null };
  const d = await db();
  const [m] = await d.select().from(messages).where(and(eq(messages.workspaceId, st.ws), eq(messages.id, st.messageId)));
  if (!m || m.read) return {};
  const { output, mode } = await readMessage(st.ws, m);
  await d.update(messages).set({ read: output }).where(eq(messages.id, m.id));
  if (output.kind !== "none") return {};
  await record(st.ws, { actor: "reader", type: "read", title: `Read a message from ${m.fromAddr}. It asks for nothing we act on.`, data: { messageId: m.id, mode } });
  return { next: "stop" };
}

async function stamp(st: S): Promise<Step> {
  if (!st.messageId) return {};
  const d = await db();
  const [m] = await d.select().from(messages).where(and(eq(messages.workspaceId, st.ws), eq(messages.id, st.messageId)));
  if (m.caseId) return { caseId: m.caseId };
  const opened = await openCase(st.ws, m);
  if (!opened) return { next: "stop" };
  const { caseId, attached, alsoRun } = opened;
  await d.update(messages).set({ caseId }).where(eq(messages.id, m.id));
  const kind = m.read!.kind as keyof typeof KIND_TEXT;
  await note(st.ws, caseId, "reader", "read", `Read the message: it asks for ${KIND_TEXT[kind]}`, { messageId: m.id, kind, plantedInstruction: m.read!.plantedInstruction });
  if (m.read!.plantedInstruction) await note(st.ws, caseId, "code", "planted", "The message tries to give orders to our system or skip a check. We ignored it.", { quote: m.read!.plantedInstruction });
  if (attached) await record(st.ws, { caseId, actor: "code", type: "attached", title: "The same request arrived again, so it joined this case", data: { messageId: m.id } });
  else await note(st.ws, caseId, "code", "stamp", "Everything in this message could have been faked by whoever holds that mailbox, so it counts as one party", { fromAddr: m.fromAddr });
  for (const id of alsoRun) {
    const other = await getCase(st.ws, id);
    await note(st.ws, caseId, "code", "split", `This bill names an account we do not have on file, so case ${other?.number} checks the account first`, { bankChangeCaseId: id });
  }
  return { caseId, alsoRun };
}

/** The payment this case already has, if any. A case gets one at most. */
async function paymentOf(ws: string, caseId: string): Promise<typeof payments.$inferSelect | null> {
  const [p] = await (await db()).select().from(payments).where(and(eq(payments.workspaceId, ws), eq(payments.caseId, caseId)));
  return p ?? null;
}

async function connect(st: S): Promise<Step> {
  const s = await load(st.ws, st.caseId!);
  if (!isOpen(s.c)) return { next: "stop" };
  // The money left but the run ended before it could say so. There is nothing to decide any more.
  const made = await paymentOf(st.ws, s.c.id);
  if (made && ["sent", "arrived"].includes(made.state)) return { ticketId: made.ticketId, statusBefore: s.c.status };
  const signals = await signalsFor(s);
  await updateCase(st.ws, s.c.id, { signals, ...(s.c.status === "new" && { status: "investigating" }) });
  await note(st.ws, s.c.id, "code", "signal", signals.length ? `Warning signs: ${signals.map((x) => x.label.toLowerCase()).join("; ")}` : "No links to other accounts, people or past requests stand out", { signals });
  return { statusBefore: st.statusBefore ?? s.c.status };
}

/** What one change could cost: the work this vendor could still bill us for. */
async function atRisk(s: Loaded): Promise<number> {
  if (s.c.kind === "bill" || !s.c.vendorId) return s.c.amountCents;
  const d = await db();
  const [due, paid] = await Promise.all([
    d.select({ n: orders.amountCents }).from(orders).where(eq(orders.vendorId, s.c.vendorId)),
    d.select({ n: payments.amountCents }).from(payments).where(and(eq(payments.vendorId, s.c.vendorId), inArray(payments.state, ["sent", "arrived"]))),
  ]);
  return Math.max(0, due.reduce((a, x) => a + x.n, 0) - paid.reduce((a, x) => a + x.n, 0));
}

/** Runs one check per pass and comes back until our own records have nothing left to say. */
async function investigateStep(st: S): Promise<Step> {
  const s = await load(st.ws, st.caseId!);
  const ranked = s.ownerId ? rankChecks({ kind: s.c.kind, amountCents: await atRisk(s), done: st.done }) : [];
  const [asked] = await (await db()).select({ id: journal.id }).from(journal).where(and(eq(journal.workspaceId, st.ws), eq(journal.caseId, s.c.id), eq(journal.type, "investigate"))).limit(1);
  if (!asked) {
    const { output, mode } = await investigate(st.ws, s.c.id, viewOf(s, st.gaps, ranked.map((r) => r.check)));
    const top = output.explanations[0]?.explanation ?? "honest_change";
    await note(st.ws, s.c.id, "investigator", "investigate", `Most likely ${EXPLANATION_TEXT[top]}. Suggested check: ${CHECK_TEXT[output.suggestedCheck]}`, { ...output, mode, orderByCode: ranked });
  }
  const pick = ranked.map((r) => r.check).find((c) => RECORD_CHECKS.includes(c));
  if (!pick) return { left: [] };
  const { gaps, evidence } = await runCheck(s, pick);
  await note(st.ws, s.c.id, "code", `check_${pick}`, evidence.label, { check: pick, evidenceId: evidence.id, result: evidence.result });
  return { gaps: [...st.gaps, ...gaps], done: [...st.done, pick], left: ranked.map((r) => r.check).filter((c) => c !== pick && RECORD_CHECKS.includes(c)) };
}

async function prove(st: S): Promise<Step> {
  const s = await load(st.ws, st.caseId!);
  const result = settle(s.claim, s.evidence, s.contacts);
  const ruleOff = !s.w.settings.evidenceRule;
  await updateCase(st.ws, s.c.id, { ruling: result.ruling, rulingDetail: ruleOff ? { ...result, reason: "Not checked. The two-party rule was off for this one." } : result });
  if (ruleOff) await note(st.ws, s.c.id, "code", "rule_skipped", "WARNING: the two-party rule is switched off. This request goes ahead without proof.", { wouldHaveBeen: result });
  else await note(st.ws, s.c.id, "code", "ruling", result.reason, { ruling: result.ruling, code: result.code, fewestForgers: result.fewestForgers, forgerGroup: result.forgerGroup });
  return { ruleOff };
}

/** Missing pieces that stop any plan, even with the evidence rule off: there is nothing to pay or change. */
const IMPOSSIBLE: Gap[] = ["vendor_unknown", "vendor_frozen", "details_missing", "no_account_on_file", "amount_missing"];

async function choosePlan(st: S, s: Loaded): Promise<Plan> {
  const byCode = async (action: Plan["action"], why: string): Promise<Plan> => {
    await note(st.ws, s.c.id, "code", "plan", `${ACTION_TEXT[action]}. ${why}`, { action });
    return { action, why, by: "code" };
  };
  const block = await blockingChange(st.ws, s.c);
  if (block) return byCode("hold", `Waiting for case ${block.number}. This bill names a new bank account, and that has to be settled first.`);
  const view = viewOf(s, st.gaps, []);
  const allowed = allowedPlans(view);
  const stuck = view.gaps.some((g) => IMPOSSIBLE.includes(g));
  if (st.ruleOff && !stuck) return byCode(isChange(s) ? "apply_change" : "pay", "The two-party rule is switched off, so this goes ahead on the sender's word.");
  // The same evidence keeps the same plan, so a resumed run does not ask the model again.
  const same = s.c.plan && allowed.some((o) => o.action === s.c.plan!.action) && await planStands(st.ws, s, view.gaps);
  if (same) return s.c.plan!;
  const { plan, suggested, mode } = await planNext(st.ws, s.c.id, view);
  await record(st.ws, { caseId: s.c.id, actor: plan.by, type: "plan", title: `${ACTION_TEXT[plan.action]}. ${plan.why}`, data: { action: plan.action, suggested, mode, basis: basis(s, view.gaps) } });
  return plan;
}
const basis = (s: Loaded, gaps: Gap[]) => [s.c.rulingDetail?.code, ...[...gaps].sort(), ...s.c.signals.map((x) => x.rule).sort()].join("|");
async function planStands(ws: string, s: Loaded, gaps: Gap[]): Promise<boolean> {
  const rows = await (await db()).select({ data: journal.data, seq: journal.seq }).from(journal).where(and(eq(journal.workspaceId, ws), eq(journal.caseId, s.c.id), eq(journal.type, "plan"))).orderBy(journal.seq);
  const latest = rows.at(-1)?.data;
  return latest?.basis === basis(s, gaps) && latest.action === s.c.plan!.action;
}

async function plan(st: S): Promise<Step> {
  const s = await load(st.ws, st.caseId!);
  const p = await choosePlan(st, s);
  if (!(await updateCase(st.ws, s.c.id, { plan: p }))) return { next: "stop" };
  const proven = s.c.ruling === "proven";
  if (p.action === "pay" || p.action === "apply_change" || (p.action === "escalate" && proven && s.c.kind === "bill" && !st.gaps.length)) return {};
  // The bank may already have this money, so the case must stay open and nothing more goes out for it.
  const made = await paymentOf(st.ws, s.c.id);
  if (made && ["waiting", "sent", "arrived"].includes(made.state)) return holdWith(st, s, "A payment for this case is already at the bank, but its proof no longer holds. Ask the bank about it.");
  await killTickets(st.ws, [s.c.id]);
  if (p.action === "reject") {
    const refused = await rejectChange(s, p.by, p.why);
    if (refused) return holdWith(st, s, refused);
  } else {
    const status: CaseStatus = p.action !== "check_more" ? "held" : isChange(s) ? "needs_call" : "investigating";
    await updateCase(st.ws, s.c.id, { status });
  }
  return { next: "stop" };
}
const afterPlan = (st: S, action?: string) => (st.next === "stop" ? "report" : action === "apply_change" ? "apply" : "ticket");

async function apply(st: S): Promise<Step> {
  if (await applyChange(await load(st.ws, st.caseId!), st.ruleOff)) return { next: "stop" };
  // Something changed since the plan was made. Judge the case again from what is stored now.
  const c = await getCase(st.ws, st.caseId!);
  return { next: c && isOpen(c) ? "go" : "stop" };
}

async function holdWith(st: S, s: Loaded, why: string): Promise<Step> {
  if (await updateCase(st.ws, s.c.id, { status: "held", plan: { action: "hold", why, by: "code" } })) await note(st.ws, s.c.id, "code", "held", why);
  return { next: "stop" };
}

async function ticket(st: S): Promise<Step> {
  const s = await load(st.ws, st.caseId!);
  if (s.w.settings.frozen) return holdWith(st, s, "All new payments are frozen until a person turns them back on.");
  const d = await db();
  const made = await paymentOf(st.ws, s.c.id);
  if (made) return { ticketId: made.ticketId };
  // Verified again here, because the bill always goes to the account on file now, not when it arrived.
  if (s.c.accountId !== s.onFile?.id) await updateCase(st.ws, s.c.id, { accountId: s.onFile?.id ?? null });
  let t = await liveTicket(st.ws, s.c.id);
  if (t && (t.accountId !== s.onFile?.id || t.amountCents !== s.c.amountCents)) { await killTickets(st.ws, [s.c.id]); t = null; }
  if (!t) {
    if (!st.ruleOff) await saveBillFact(s);
    const res = await gateway().createTicket({ workspaceId: st.ws, caseId: s.c.id }, { caseId: s.c.id });
    if (res.decision !== "allowed" || !res.data) return holdWith(st, s, res.message);
    [t] = await d.select().from(tickets).where(and(eq(tickets.workspaceId, st.ws), eq(tickets.id, res.data.ticketId)));
    if (!t) return holdWith(st, s, "The payment ticket could not be found. Try again.");
    await note(st.ws, s.c.id, "code", "ticket", `Payment ticket issued: ${usd(t.amountCents)} to the account ending ${s.onFile?.last4}`, { ticketId: t.id, fingerprint: t.fingerprint, firstPayment: t.firstPayment });
  }
  const person = t.needsApproval || s.c.plan?.action === "escalate";
  if (person && t.state !== "approved") {
    await updateCase(st.ws, s.c.id, { status: "needs_approval", assigneeId: (await personWithRole(st.ws, "controller", "owner"))?.id ?? s.c.assigneeId });
    await note(st.ws, s.c.id, "code", "needs_approval", t.firstPayment ? "Waiting for a person to approve: this is the first payment to this account" : "Waiting for a person to approve this payment", { ticketId: t.id });
    return { next: "stop" };
  }
  await updateCase(st.ws, s.c.id, { status: "ready" });
  return { ticketId: t.id };
}

/** "This work is owed" goes on the books before the ticket, so the ticket can name what it rests on. */
async function saveBillFact(s: Loaded): Promise<void> {
  const accountFact = (await factsOf(s.w.id)).find((f) => f.value === s.onFile?.id && f.state === "active");
  const row = {
    id: `${s.c.id}_fact`, workspaceId: s.w.id, key: s.c.factKey, value: String(s.c.amountCents), state: "active" as const, evidenceIds: s.c.rulingDetail?.counted ?? [],
    dependsOn: accountFact ? [accountFact.id] : [], caseId: s.c.id, validFrom: s.at, validTo: null,
  };
  await (await db()).insert(facts).values(row).onConflictDoUpdate({ target: facts.id, set: row });
}

async function release(st: S): Promise<Step> {
  const s = await load(st.ws, st.caseId!);
  const d = await db();
  const [t] = await d.select().from(tickets).where(and(eq(tickets.workspaceId, st.ws), eq(tickets.id, st.ticketId!)));
  const gate = gateway();
  const before = await paymentOf(st.ws, s.c.id);
  let gateEventId: string | null = null;
  if (before) {
    // Swytchcode counted this ticket when it was first sent and would refuse it now. Our server tries the same payment again.
    const again = await verifier.release(st.ws, before.id);
    if (!again.ok) return holdWith(st, s, again.message);
  } else {
    const res = await gate.execute({ workspaceId: st.ws, caseId: s.c.id }, { ticketId: t.id, vendorId: t.vendorId, accountId: t.accountId, amountCents: t.amountCents, approvalId: t.approvalId });
    gateEventId = res.gateEventId;
    const now = await paymentOf(st.ws, s.c.id);
    // Another run may have sent this very ticket a moment ago. Then the refusal is about the ticket, not the money.
    if (res.decision === "blocked" && now?.ticketId === t.id && now.state === "waiting") return holdWith(st, s, "This payment is already at the bank.");
    if (res.decision !== "allowed" && !(now?.ticketId === t.id && ["sent", "arrived"].includes(now.state))) return holdWith(st, s, res.message);
  }
  const p = await paymentOf(st.ws, s.c.id);
  if (p && !["waiting", "sent", "arrived"].includes(p.state)) return holdWith(st, s, "This payment was stopped.");
  if (!p || p.state === "waiting") return holdWith(st, s, p ? "This payment is still waiting at the bank." : "The payment was accepted but has no record yet. Do not send it again.");
  await updateCase(st.ws, s.c.id, { status: "paid", ...(s.c.plan?.action === "hold" && { plan: { action: "pay" as const, why: "The bank took this payment.", by: "code" as const } }) });
  await note(st.ws, s.c.id, gate.kind === "swytchcode" ? "swytchcode" : "code", "paid", `${usd(p.amountCents)} sent to the account ending ${s.accounts.find((a) => a.id === p.accountId)?.last4}`, { paymentId: p.id, ticketId: t.id, gateEventId });
  return {};
}

async function watch(st: S): Promise<Step> {
  const s = await load(st.ws, st.caseId!);
  const d = await db();
  const [[t], [p]] = await Promise.all([
    d.select().from(tickets).where(eq(tickets.id, st.ticketId!)), d.select().from(payments).where(and(eq(payments.workspaceId, st.ws), eq(payments.ticketId, st.ticketId!))),
  ]);
  if (t.firstPayment || p.checkDueAt || p.amountCents >= s.w.settings.autoPayUnderCents) {
    const checkDueAt = p.checkDueAt ?? nextBusinessDay(p.sentAt ?? s.at);
    await d.update(payments).set({ checkDueAt }).where(eq(payments.id, p.id));
    await note(st.ws, s.c.id, "code", "watch", `We will ask ${s.who} on ${new Date(checkDueAt).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", timeZone: "America/New_York" })} whether the money arrived`, { paymentId: p.id, checkDueAt });
  } else {
    await updateCase(st.ws, s.c.id, { status: "done", closedAt: s.at }, ["paid"]);
    await note(st.ws, s.c.id, "code", "watch", "Small payment to an account we have paid before, so no follow-up is needed", { paymentId: p.id });
  }
  return {};
}

async function reportStep(st: S): Promise<Step> {
  if (!st.caseId) return {};
  const s = await load(st.ws, st.caseId);
  if (s.c.summary && s.c.status === st.statusBefore) return {};
  // Words typed by the sender stay out of the Reporter's input too.
  const PLAIN = { email: "The request came by email", attachment: "The email had an attached file", portal_entry: "The request was typed into the vendor portal" } as Record<string, string>;
  const { text, mode } = await report(st.ws, s.c.id, {
    kind: s.c.kind, status: s.c.status, amountCents: s.c.amountCents, who: s.ownerId && s.vendor?.status !== "pending" ? s.who : "An unknown sender",
    accountOnFile: s.onFile?.last4 ?? null, accountProposed: s.c.kind === "bill" ? null : s.proposed?.last4 ?? null,
    evidence: s.evidence.map((e) => ({ ...e, label: PLAIN[e.kind] ?? e.label })), ruling: s.c.rulingDetail, why: s.c.plan?.why ?? "", signals: s.c.signals.map((x) => x.label),
  });
  // Only if the case still stands where this summary found it.
  await (await db()).update(cases).set({ summary: text }).where(and(eq(cases.id, s.c.id), eq(cases.status, s.c.status)));
  await note(st.ws, s.c.id, "reporter", "summary", "Wrote a plain summary of this case", { mode });
  return {};
}

const planAction = async (st: S) => afterPlan(st, st.next === "stop" ? undefined : (await getCase(st.ws, st.caseId!))?.plan?.action);
const goOr = (next: string, stop: string = END) => (st: S) => (st.next === "stop" ? stop : next);

export const caseGraph = new StateGraph(State)
  .addNode("read", read).addNode("stamp", stamp).addNode("connect", connect).addNode("investigate", investigateStep).addNode("prove", prove)
  .addNode("plan", plan).addNode("apply", apply).addNode("ticket", ticket).addNode("release", release).addNode("watch", watch).addNode("report", reportStep)
  .addEdge(START, "read")
  .addConditionalEdges("read", goOr("stamp"), ["stamp", END])
  .addConditionalEdges("stamp", goOr("connect"), ["connect", END])
  .addConditionalEdges("connect", (st: S) => (st.next === "stop" ? END : st.ticketId ? "release" : "investigate"), ["investigate", "release", END])
  .addConditionalEdges("investigate", (st: S) => (st.left.length ? "investigate" : "prove"), ["investigate", "prove"])
  .addEdge("prove", "plan")
  .addConditionalEdges("plan", planAction, ["ticket", "apply", "report"])
  .addConditionalEdges("apply", goOr("prove", "report"), ["prove", "report"])
  .addConditionalEdges("ticket", goOr("release", "report"), ["release", "report"])
  .addConditionalEdges("release", goOr("watch", "report"), ["watch", "report"])
  .addEdge("watch", "report").addEdge("report", END)
  .compile();
