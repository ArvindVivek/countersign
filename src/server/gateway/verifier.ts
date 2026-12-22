import { and, desc, eq, inArray, isNull, ne, or, sql } from "drizzle-orm";
import { compareTicket, ticketFingerprint } from "@/core/ticket";
import type { TicketFields } from "@/core/types";
import { db, type Db } from "@/db/client";
import { accounts, cases, facts, gateEvents, journal, messages, orders, payments, people, receipts, tickets, vendors, workspaces } from "@/db/schema";
import type { ExecuteRequest, GateResult, Verifier } from "@/server/contracts";
import { newId } from "@/server/ids";
import { record, recordIn } from "@/server/journal";
import { alarmWorks } from "./alerts";
import { pickRail, sendMoney, type Rail } from "./bank";
import { finish, type Outcome } from "./events";
import { dollars } from "./format";
import { handledBy, settleStored } from "./proof";
import { swy } from "./swy";

type Refusal = { ok: false; ruleId: string; message: string };
type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
type Reader = Pick<Db, "select">;
type Ticket = typeof tickets.$inferSelect;
type Case = typeof cases.$inferSelect;
type Account = typeof accounts.$inferSelect;
type Settings = (typeof workspaces.$inferSelect)["settings"];
const no = (ruleId: string, message: string): Refusal => ({ ok: false, ruleId, message });
const isRefusal = (v: object): v is Refusal => "ok" in v && v.ok === false;
const fieldsOf = (t: Ticket): TicketFields => ({ caseId: t.caseId, vendorId: t.vendorId, accountId: t.accountId, amountCents: t.amountCents, orderId: t.orderId, firstPayment: t.firstPayment, factIds: t.factIds });
const PAID = ["sent", "arrived", "waiting", "doubted"] as const;
/** A finished case pays nothing more. */
const CLOSED: Case["status"][] = ["paid", "done", "rejected", "recovering"];
export const BANK_DOWN = "bank_unavailable";
/** The bank may have taken it. Saying "no money moved" here could be false. */
export const BANK_UNKNOWN = "bank_unknown";
export const UNKNOWN_TEXT = "We do not know yet if the bank took this payment. It stays waiting, and trying again cannot pay it twice.";
/** Not a refusal by a rule: the payment is waiting and can be tried again. */
export const isBankTrouble = (ruleId: string) => ruleId === BANK_DOWN || ruleId === BANK_UNKNOWN;

/** Every fact below is read from the database inside one transaction. Nothing the caller says is believed. */
async function open(tx: Tx, workspaceId: string) {
  const [w] = await tx.select().from(workspaces).where(eq(workspaces.id, workspaceId)).for("update");
  if (!w) return no("unknown_workspace", "This company does not exist.");
  if (w.settings.frozen) return no("frozen", "All payments are stopped until a person turns them back on.");
  return w;
}

async function vendorCanBePaid(tx: Reader, workspaceId: string, vendorId: string | null) {
  const [v] = vendorId ? await tx.select().from(vendors).where(and(eq(vendors.workspaceId, workspaceId), eq(vendors.id, vendorId))) : [];
  if (!v) return no("unknown_vendor", "This bill is not tied to a known vendor.");
  if (v.status === "frozen") return no("vendor_frozen", `Payments to ${v.name} are stopped while we look into a missing payment.`);
  if (v.status !== "active") return no("vendor_not_approved", `${v.name} is not an approved vendor yet.`);
  return v;
}

/** The proof as it stands now, not the ruling saved on the case. */
async function stillProven(tx: Reader, c: Case, settings: Settings): Promise<Refusal | null> {
  if (!settings.evidenceRule) return null;
  const { ruling } = await settleStored(tx, c);
  return ruling.ruling === "proven" ? null : no(ruling.code, ruling.reason);
}

/** An account can get on file while the evidence rule is off, or its proof can fall later. So the case that put it there has to hold up now. */
async function accountProven(tx: Reader, acc: Account, vendorName: string, settings: Settings): Promise<Refusal | null> {
  if (!settings.evidenceRule || !acc.caseId) return null;
  const [origin] = await tx.select().from(cases).where(and(eq(cases.workspaceId, acc.workspaceId), eq(cases.id, acc.caseId)));
  const refused = origin ? await stillProven(tx, origin, settings) : no("no_trusted_evidence", "");
  return refused && no(refused.ruleId, `Nobody proved that the account ending ${acc.last4} belongs to ${vendorName}, so it cannot be paid.`);
}

/** Another case that already paid this invoice, however the number was typed. */
async function paidTwin(tx: Reader, c: Case): Promise<Refusal | null> {
  const key = (c.invoiceNumber ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (!key || !c.vendorId) return null;
  const [twin] = await tx.select({ number: cases.number }).from(cases).innerJoin(payments, eq(payments.caseId, cases.id)).where(and(
    eq(cases.workspaceId, c.workspaceId), eq(cases.vendorId, c.vendorId), sql`regexp_replace(upper(${cases.invoiceNumber}), '[^A-Z0-9]', '', 'g') = ${key}`, ne(cases.id, c.id), inArray(payments.state, [...PAID])));
  return twin ? no("duplicate_invoice", `Invoice ${c.invoiceNumber} was already paid in case ${twin.number}.`) : null;
}

/** The order and the receipt as they stand now. Another bill may have used them up since this one was checked. */
async function enoughLeft(tx: Reader, c: Case, amountCents: number, settings: Settings): Promise<Refusal | null> {
  if (!settings.evidenceRule || !c.orderId) return null;
  const [order] = await tx.select().from(orders).where(and(eq(orders.workspaceId, c.workspaceId), eq(orders.id, c.orderId)));
  if (!order) return no("no_trusted_evidence", "The order for this bill is no longer on file.");
  const got = await tx.select({ n: receipts.amountCents }).from(receipts).where(and(eq(receipts.workspaceId, c.workspaceId), eq(receipts.orderId, c.orderId)));
  const spent = await tx.select({ n: payments.amountCents }).from(payments).innerJoin(cases, eq(cases.id, payments.caseId)).where(and(
    eq(payments.workspaceId, c.workspaceId), eq(cases.orderId, c.orderId), inArray(payments.state, ["waiting", "sent", "arrived"])));
  const sum = (xs: { n: number }[]) => xs.reduce((a, x) => a + x.n, 0), used = sum(spent);
  if (used + amountCents > order.amountCents) return no("order_used_up", `Order ${order.number} has ${dollars(Math.max(0, order.amountCents - used))} left, which does not cover this payment.`);
  if (used + amountCents > sum(got)) return no("order_used_up", `Only ${dollars(Math.max(0, sum(got) - used))} of the work on order ${order.number} is confirmed and not yet paid.`);
  return null;
}

/** Warning signs and planted orders mean a person looks first. Kept here too, so a direct call to the gateway cannot skip it. */
async function looksOdd(tx: Reader, c: Case): Promise<boolean> {
  if (c.signals.length) return true;
  const mail = await tx.select({ read: messages.read }).from(messages).where(and(eq(messages.workspaceId, c.workspaceId), or(eq(messages.caseId, c.id), eq(messages.id, c.messageId ?? ""))));
  return mail.some((m) => m.read?.plantedInstruction);
}

export async function issueTicket(workspaceId: string, caseId: string): ReturnType<Verifier["issueTicket"]> {
  if (!(await alarmWorks(workspaceId))) return no("alarm_down", "An alert could not be sent, so no new payment can start until one gets through.");
  const d = await db();
  const out = await d.transaction(async (tx) => {
    const w = await open(tx, workspaceId);
    if (isRefusal(w)) return w;
    const [c] = await tx.select().from(cases).where(and(eq(cases.workspaceId, workspaceId), eq(cases.id, caseId)));
    if (!c) return no("unknown_case", "There is no such case.");
    if (c.kind !== "bill" || c.amountCents <= 0) return no("not_a_bill", "Only a bill with an amount can be paid.");
    const v = await vendorCanBePaid(tx, workspaceId, c.vendorId);
    if (isRefusal(v)) return v;

    // A bill pays the account on file. An account named in the bill itself only counts once it is on file.
    const [acc] = await tx.select().from(accounts).where(and(
      eq(accounts.workspaceId, workspaceId), eq(accounts.ownerId, v.id), eq(accounts.state, "on_file"), isNull(accounts.validTo),
      c.accountId ? eq(accounts.id, c.accountId) : undefined,
    )).orderBy(desc(accounts.validFrom)).limit(1);
    if (!acc) return no("account_not_on_file", c.accountId ? "The account on this bill is not the one we have on file." : `There is no confirmed account for ${v.name}.`);

    const [paid] = await tx.select({ id: payments.id, state: payments.state }).from(payments).where(and(eq(payments.workspaceId, workspaceId), eq(payments.caseId, c.id), inArray(payments.state, [...PAID])));
    if (paid) return no("already_paid", paid.state === "waiting" ? "This bill already has a payment waiting at the bank." : "This bill was already paid.");
    if (CLOSED.includes(c.status)) return no("ticket_closed", "This case is already closed.");
    const refused = await paidTwin(tx, c) ?? await stillProven(tx, c, w.settings) ?? await accountProven(tx, acc, v.name, w.settings);
    if (refused) return refused;

    const [before] = await tx.select({ id: payments.id }).from(payments).where(and(eq(payments.workspaceId, workspaceId), eq(payments.accountId, acc.id), inArray(payments.state, ["sent", "arrived"]))).limit(1);
    const needsApproval = !before || c.amountCents > w.settings.autoPayUnderCents || await looksOdd(tx, c);
    const known = await tx.select().from(facts).where(and(eq(facts.workspaceId, workspaceId), eq(facts.state, "active")));
    const fields: TicketFields = {
      caseId: c.id, vendorId: v.id, accountId: acc.id, amountCents: c.amountCents, orderId: c.orderId, firstPayment: !before,
      factIds: known.filter((f) => f.caseId === c.id || f.value === acc.id || (acc.caseId && f.caseId === acc.caseId)).map((f) => f.id).sort(),
    };
    const fingerprint = ticketFingerprint(fields);
    const live = await tx.select().from(tickets).where(and(eq(tickets.workspaceId, workspaceId), eq(tickets.caseId, c.id), inArray(tickets.state, ["issued", "approved"]))).for("update");
    let carried: Pick<Ticket, "approvalId" | "approvedById" | "approvedAt"> | null = null;
    for (const t of live) {
      const same = t.fingerprint === fingerprint;
      if (same && t.needsApproval === needsApproval && !(await wasTried(tx, t))) return { ticket: t, fresh: false, skipped: false };
      // One run per ticket counts every send, so a ticket that got lost on the way needs a new number. The card is
      // the same down to its fingerprint, so a person's approval of it still stands.
      await tx.update(tickets).set({ state: "dead" }).where(eq(tickets.id, t.id));
      if (same && t.state === "approved") carried = { approvalId: t.approvalId, approvedById: t.approvedById, approvedAt: t.approvedAt };
    }
    const [ticket] = await tx.insert(tickets).values({
      id: newId("tkt"), workspaceId, ...fields, fingerprint, needsApproval,
      ...(carried ?? {}), state: carried ? "approved" : "issued", createdAt: w.simNow,
    }).returning();
    return { ticket, fresh: true, skipped: !w.settings.evidenceRule };
  });
  if (isRefusal(out)) return out;
  const { ticket, fresh, skipped } = out;
  if (skipped) await record(workspaceId, { caseId, actor: "code", type: "evidence_rule_skipped", title: "The two-party rule is switched off. This ticket was issued without checking who could have faked the proof", data: { ticketId: ticket.id } });
  if (fresh) await record(workspaceId, { caseId, actor: "code", type: "ticket_issued", title: `One-time ticket issued for ${dollars(ticket.amountCents)}${ticket.needsApproval ? ". A person has to approve it" : ""}`, data: { ticketId: ticket.id, fingerprint: ticket.fingerprint } });
  return { ok: true, ticketId: ticket.id, fields: fieldsOf(ticket) };
}

async function wasTried(tx: Tx, t: Ticket): Promise<boolean> {
  const [e] = await tx.select({ id: gateEvents.id }).from(gateEvents).where(and(
    eq(gateEvents.workspaceId, t.workspaceId), eq(gateEvents.ticketId, t.id), eq(gateEvents.tool, "countersign.payment.execute"),
    or(eq(gateEvents.decision, "error"), eq(gateEvents.layer, "verifier")),
  )).limit(1);
  return Boolean(e);
}

/** Called by the vault route, or directly when no Swytchcode account is connected. */
export async function approveTicket(workspaceId: string, ticketId: string, approverId: string, cardFingerprint: string): ReturnType<Verifier["approve"]> {
  const d = await db();
  const out = await d.transaction(async (tx) => {
    const w = await open(tx, workspaceId);
    if (isRefusal(w)) return w;
    const [t] = await tx.select().from(tickets).where(and(eq(tickets.workspaceId, workspaceId), eq(tickets.id, ticketId))).for("update");
    if (!t) return no("unknown_ticket", "There is no such ticket.");
    if (t.state === "used" || t.state === "dead") return no("ticket_closed", "This ticket can no longer be approved.");
    const [p] = await tx.select().from(people).where(and(eq(people.workspaceId, workspaceId), eq(people.id, approverId)));
    if (!p) return no("unknown_person", "We do not know who is approving this.");
    if (p.role !== "controller" && p.role !== "owner") return no("wrong_role", `${p.name} cannot approve payments. A controller or the owner has to.`);
    const hand = await handledBy(tx, t);
    if (hand.all.has(p.id)) return no("same_person", `${p.name} already took part in checking this payment. Someone else has to approve it.`);
    if (ticketFingerprint(fieldsOf(t)) !== t.fingerprint || cardFingerprint !== t.fingerprint) return no("card_changed", "The payment is not the one on the card you saw. Open it again and check.");
    if (t.state === "approved" && t.approvalId) return t.approvedById === p.id ? { approvalId: t.approvalId, t, p, fresh: false } : no("ticket_closed", "Someone already approved this payment.");
    const approvalId = newId("apr");
    await tx.update(tickets).set({ state: "approved", approvalId, approvedById: p.id, approvedAt: w.simNow }).where(eq(tickets.id, t.id));
    return { approvalId, t, p, fresh: true };
  });
  if (isRefusal(out)) return out;
  if (out.fresh) await record(workspaceId, { caseId: out.t.caseId, actor: out.p.id, type: "ticket_approved", title: `${out.p.name} approved ${dollars(out.t.amountCents)}`, data: { ticketId, approvalId: out.approvalId } });
  return { ok: true, approvalId: out.approvalId };
}

/** Is the vendor, the account and the proof behind both still good at this moment? */
async function whyNotNow(tx: Reader, workspaceId: string, t: { vendorId: string; accountId: string; caseId: string }, settings: Settings): Promise<Refusal | { acc: Account; c: Case }> {
  const v = await vendorCanBePaid(tx, workspaceId, t.vendorId);
  if (isRefusal(v)) return v;
  const [acc] = await tx.select().from(accounts).where(and(eq(accounts.workspaceId, workspaceId), eq(accounts.id, t.accountId), eq(accounts.ownerId, t.vendorId), eq(accounts.state, "on_file"), isNull(accounts.validTo)));
  if (!acc) return no("account_not_on_file", "This account is no longer on file.");
  const [c] = await tx.select().from(cases).where(and(eq(cases.workspaceId, workspaceId), eq(cases.id, t.caseId)));
  if (!c) return no("unknown_case", "There is no such case.");
  return await stillProven(tx, c, settings) ?? await accountProven(tx, acc, v.name, settings) ?? { acc, c };
}

const ASKED: Record<string, string> = { vendorId: "vendor", accountId: "bank account", amountCents: "amount" };
export async function executeTicket(workspaceId: string, req: ExecuteRequest): ReturnType<Verifier["execute"]> {
  const d = await db();
  const out = await d.transaction(async (tx) => {
    const w = await open(tx, workspaceId);
    if (isRefusal(w)) return w;
    const [t] = await tx.select().from(tickets).where(and(eq(tickets.workspaceId, workspaceId), eq(tickets.id, req.ticketId))).for("update");
    if (!t) return no("unknown_ticket", "We never issued this ticket.");
    const { ok, mismatches } = compareTicket(t, req);
    if (!ok) return no("ticket_mismatch", `The ${mismatches.map((m) => ASKED[m.field] ?? m.field).join(" and the ")} is not what this ticket allows.`);
    if (t.state === "used") {
      const [p] = await tx.select().from(payments).where(and(eq(payments.workspaceId, workspaceId), eq(payments.ticketId, t.id)));
      if (p?.state === "waiting" || p?.state === "sent" || p?.state === "arrived") return { paymentId: p.id };
      return no("ticket_closed", "This ticket was already used.");
    }
    if (t.state === "dead") return no("ticket_closed", "This ticket is no longer valid.");

    // The world may have changed since the ticket was issued: a "no" on the phone, a freeze, a closed account, another bill on the same order.
    const [c] = await tx.select().from(cases).where(and(eq(cases.workspaceId, workspaceId), eq(cases.id, t.caseId)));
    if ((t.needsApproval || (c && await looksOdd(tx, c))) && (t.state !== "approved" || !t.approvalId || t.approvalId !== req.approvalId)) return no("approval_missing", "A person has to approve this payment first.");
    const now = await whyNotNow(tx, workspaceId, t, w.settings);
    const [paid] = await tx.select({ id: payments.id }).from(payments).where(and(eq(payments.workspaceId, workspaceId), eq(payments.caseId, t.caseId), inArray(payments.state, [...PAID]))).limit(1);
    const changed = isRefusal(now) ? null : paid ? no("already_paid", "This bill already has a payment.")
      : CLOSED.includes(now.c.status) ? no("ticket_closed", "This case is already closed.")
        : await paidTwin(tx, now.c) ?? await enoughLeft(tx, now.c, t.amountCents, w.settings);
    if (isRefusal(now) || changed) {
      await tx.update(tickets).set({ state: "dead" }).where(eq(tickets.id, t.id));
      return isRefusal(now) ? now : changed!;
    }
    await tx.update(tickets).set({ state: "used" }).where(eq(tickets.id, t.id));
    const paymentId = newId("pay");
    await tx.insert(payments).values({
      id: paymentId, workspaceId, caseId: t.caseId, ticketId: t.id, vendorId: t.vendorId, accountId: t.accountId, amountCents: t.amountCents,
      state: "waiting", rail: pickRail(now.acc.stripeAccountId), checkDueAt: t.needsApproval ? nextWorkday(w.simNow) : null,
    });
    return { paymentId };
  });
  return isRefusal(out) ? out : release(workspaceId, out.paymentId);
}

/** What the last try told us. "sending" with nothing after it means that try never came back. */
const TRIES = ["payment_sending", "payment_unknown", "payment_waiting"];
/** Longer than one try can take (two bank calls of at most 45 seconds), so a younger "sending" is still on its way. */
const TRY_MS = 100_000;

/** One try at a time. Two servers may both want to send this payment, so the check and the note happen under the workspace lock. */
async function startTry(workspaceId: string, paymentId: string, title: string): Promise<"running" | "closed" | { rail: Rail; unsure: boolean }> {
  return (await db()).transaction(async (tx) => {
    await tx.select({ id: workspaces.id }).from(workspaces).where(eq(workspaces.id, workspaceId)).for("update");
    const [p] = await tx.select().from(payments).where(and(eq(payments.workspaceId, workspaceId), eq(payments.id, paymentId)));
    if (p.state !== "waiting") return "closed";
    if (p.rail !== "stripe_sandbox") return { rail: p.rail, unsure: false };
    const [last] = await tx.select({ type: journal.type, data: journal.data }).from(journal).where(and(eq(journal.workspaceId, workspaceId), inArray(journal.type, TRIES), sql`${journal.data}->>'paymentId' = ${paymentId}`)).orderBy(desc(journal.seq)).limit(1);
    // Real time, not the company's clock: this is about how long our own server has been waiting.
    if (last?.type === "payment_sending" && Date.now() - Number(last.data.startedAt ?? 0) < TRY_MS) return "running";
    await recordIn(tx, workspaceId, { caseId: p.caseId, actor: "code", type: "payment_sending", title, data: { paymentId, startedAt: Date.now() } });
    return { rail: p.rail, unsure: Boolean(last) && last.type !== "payment_waiting" };
  });
}

/** Hands a waiting payment to the bank. Calling it again is safe, so this is also how a stuck payment is retried. */
export async function release(workspaceId: string, paymentId: string): ReturnType<Verifier["release"]> {
  const d = await db();
  const [row] = await d.select({ p: payments, stripe: accounts.stripeAccountId, vendor: vendors.name, invoice: cases.invoiceNumber, w: workspaces, approvalId: tickets.approvalId })
    .from(payments).innerJoin(accounts, eq(accounts.id, payments.accountId)).leftJoin(tickets, eq(tickets.id, payments.ticketId)).innerJoin(vendors, eq(vendors.id, payments.vendorId))
    .innerJoin(cases, eq(cases.id, payments.caseId)).innerJoin(workspaces, eq(workspaces.id, payments.workspaceId))
    .where(and(eq(payments.workspaceId, workspaceId), eq(payments.id, paymentId)));
  if (!row) return no("unknown_payment", "There is no such payment.");
  const { p, w } = row;
  if (p.state === "sent" || p.state === "arrived") return { ok: true, paymentId };
  if (p.state !== "waiting") return no("payment_closed", "This payment was stopped.");
  if (w.settings.frozen) return no("frozen", "Payments are stopped, so this one stays where it is.");
  const now = await whyNotNow(d, workspaceId, p, w.settings);
  if (isRefusal(now)) return now;

  const tell = (type: string, title: string) => record(workspaceId, { caseId: p.caseId, actor: "code", type, title, data: { paymentId } });
  const order = { paymentId, ticketId: p.ticketId, amountCents: p.amountCents, stripeAccountId: row.stripe, approvalId: row.approvalId, note: `${row.vendor}${row.invoice ? ` invoice ${row.invoice}` : ""}` };
  let rail = p.rail, unsure = false;
  if (rail === "stripe_sandbox") {
    const start = await startTry(workspaceId, paymentId, `Asked the test bank to send ${dollars(p.amountCents)} to ${row.vendor}`);
    if (start === "running") return no(BANK_UNKNOWN, UNKNOWN_TEXT);
    if (start === "closed") return no("payment_closed", "This payment was just changed. Look at it again.");
    ({ rail, unsure } = start);
  }
  let r = await sendMoney({ ...order, rail });
  // A rule that stops this try says nothing about an earlier one that never answered.
  if (!r.ok && (r.why === "unknown" || (r.why === "blocked" && unsure))) {
    await tell("payment_unknown", `We do not know yet if the bank took ${dollars(p.amountCents)} for ${row.vendor}. The payment is waiting`);
    return no(BANK_UNKNOWN, UNKNOWN_TEXT);
  }
  if (!r.ok && rail === "stripe_sandbox" && w.mode !== "live") {
    // Every practice company shares one test bank and its daily limit, so one visitor could use it up for the rest.
    const switched = await d.update(payments).set({ rail: "practice_bank" }).where(and(eq(payments.id, paymentId), eq(payments.state, "waiting"), eq(payments.rail, "stripe_sandbox"))).returning({ id: payments.id });
    // Only a freeze can have changed it, because no other server may try this payment now. Then nothing may leave.
    if (!switched.length) return no("payment_closed", "This payment was stopped.");
    await tell("practice_bank", `The shared test bank did not take this payment, so our practice bank sent it. ${r.said}`);
    rail = "practice_bank";
    r = await sendMoney({ ...order, rail });
  }
  if (!r.ok) {
    await tell("payment_waiting", `The bank did not take ${dollars(p.amountCents)} for ${row.vendor}. The payment is waiting`);
    return no(BANK_DOWN, "The bank did not take this payment. It is waiting, no money moved, and it can be tried again.");
  }
  // The money has left, so the record says so even when a freeze came in while the bank was working.
  const sent = r;
  const moved = await d.transaction(async (tx) => {
    const [clock] = await tx.select({ simNow: workspaces.simNow }).from(workspaces).where(eq(workspaces.id, workspaceId)).for("update");
    const [was] = await tx.select({ state: payments.state }).from(payments).where(eq(payments.id, paymentId)).for("update");
    if (was.state !== "waiting" && was.state !== "frozen") return null;
    await tx.update(payments).set({ state: "sent", rail, externalId: sent.externalId, payoutId: sent.payoutId, sentAt: clock.simNow, ...(was.state === "frozen" && { checkDueAt: nextWorkday(clock.simNow) }) }).where(eq(payments.id, paymentId));
    return was.state;
  });
  if (moved) {
    const late = rail === "stripe_sandbox" && !r.payoutId ? ". It is in their test balance; the last step to their bank is still open" : moved === "frozen" ? ". It left before the freeze could stop it" : "";
    await record(workspaceId, { caseId: p.caseId, actor: "code", type: "payment_sent", title: `${dollars(p.amountCents)} sent to ${row.vendor}${late}`, data: { paymentId, ticketId: p.ticketId, rail, externalId: r.externalId, payoutId: r.payoutId } });
  }
  return { ok: true, paymentId };
}

function nextWorkday(iso: string): string {
  const t = new Date(iso);
  do t.setUTCDate(t.getUTCDate() + 1); while (t.getUTCDay() === 0 || t.getUTCDay() === 6);
  return t.toISOString();
}

/**
 * A person's approval. With Swytchcode it is recorded through the vault project, and the vault's own rules check the approval
 * number again when the bank is asked to pay. The agent has no tool that makes one.
 */
export async function requestApproval(ctx: { workspaceId: string; caseId?: string | null; attack?: string | null }, ticketId: string, approverId: string, cardFingerprint: string): Promise<GateResult<{ approvalId: string }>> {
  const tool = "countersign.approval.create";
  const args = { ticket_id: ticketId, approver_id: approverId, card_fingerprint: cardFingerprint, workspace_id: ctx.workspaceId };
  const out: Outcome<{ approvalId: string }> = process.env.GATEWAY === "swytchcode"
    ? fromVault(await swy("vault", tool, { body: args }), "approval_id", (approvalId) => ({ approvalId }), "Approved.")
    : fromVerifier(await approveTicket(ctx.workspaceId, ticketId, approverId, cardFingerprint), "local_policy", "Approved.");
  return finish(ctx, tool, { ...args, ...(out.data && { approval_id: out.data.approvalId }) }, out, { ticketId });
}

/* ---------- one way to read an answer, wherever it came from ---------- */

export function fromVerifier<T extends { ok: true }>(r: T | Refusal, layer: "swytchcode" | "local_policy", message: string): Outcome<Omit<T, "ok">> {
  if (r.ok) return { decision: "allowed", layer, ruleId: null, message, data: r };
  return { decision: isBankTrouble(r.ruleId) ? "error" : "blocked", layer: "verifier", ruleId: r.ruleId, message: r.message };
}

export function fromVault<T>(r: Awaited<ReturnType<typeof swy>>, key: string, wrap: (id: string) => T, message: string): Outcome<T> {
  if (r.kind === "blocked") return { decision: "blocked", layer: "swytchcode", ruleId: r.ruleId, message: r.message };
  if (r.kind === "error") return { decision: "error", layer: "swytchcode", ruleId: null, message: r.message };
  const body = (r.data ?? {}) as Record<string, unknown>;
  const id = body[key];
  if (r.status === 200 && typeof id === "string") return { decision: "allowed", layer: "swytchcode", ruleId: null, message, data: wrap(id) };
  if ((r.status === 422 || r.status === 502) && typeof body.rule_id === "string" && typeof body.message === "string")
    return { decision: r.status === 422 ? "blocked" : "error", layer: "verifier", ruleId: body.rule_id, message: body.message };
  return { decision: "error", layer: "verifier", ruleId: null, message: "Our verifier did not accept this call, so nothing was sent." };
}

export const verifier: Verifier = {
  issueTicket,
  execute: executeTicket,
  release,
  async approve(workspaceId, ticketId, approverId, cardFingerprint) {
    const d = await db();
    const [t] = await d.select({ caseId: tickets.caseId }).from(tickets).where(and(eq(tickets.workspaceId, workspaceId), eq(tickets.id, ticketId)));
    const r = await requestApproval({ workspaceId, caseId: t?.caseId ?? null }, ticketId, approverId, cardFingerprint);
    return r.decision === "allowed" && r.data ? { ok: true, approvalId: r.data.approvalId } : no(r.ruleId ?? "unreachable", r.message);
  },
};
