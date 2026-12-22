import { and, desc, eq, inArray, isNull, ne, or } from "drizzle-orm";
import { settle } from "@/core/settle";
import { compareTicket, ticketFingerprint } from "@/core/ticket";
import type { TicketFields } from "@/core/types";
import { db, type Db } from "@/db/client";
import { accounts, cases, contacts, evidence, facts, gateEvents, orders, payments, people, receipts, tickets, vendors, workspaces } from "@/db/schema";
import type { ExecuteRequest, GateResult, Verifier } from "@/server/contracts";
import { newId } from "@/server/ids";
import { record } from "@/server/journal";
import { alarmWorks } from "./alerts";
import { pickRail, sendMoney } from "./bank";
import { finish, type Outcome } from "./events";
import { dollars } from "./format";
import { swy } from "./swy";

type Refusal = { ok: false; ruleId: string; message: string };
type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
type Ticket = typeof tickets.$inferSelect;
type Case = typeof cases.$inferSelect;
type Settings = (typeof workspaces.$inferSelect)["settings"];
const no = (ruleId: string, message: string): Refusal => ({ ok: false, ruleId, message });
const isRefusal = (v: object): v is Refusal => "ok" in v && v.ok === false;
const fieldsOf = (t: Ticket): TicketFields => ({ caseId: t.caseId, vendorId: t.vendorId, accountId: t.accountId, amountCents: t.amountCents, orderId: t.orderId, firstPayment: t.firstPayment, factIds: t.factIds });
const PAID = ["sent", "arrived", "waiting", "doubted"] as const;
export const BANK_DOWN = "bank_unavailable";

/** Every fact below is read from the database inside one transaction. Nothing the caller says is believed. */
async function open(tx: Tx, workspaceId: string) {
  const [w] = await tx.select().from(workspaces).where(eq(workspaces.id, workspaceId)).for("update");
  if (!w) return no("unknown_workspace", "This company does not exist.");
  if (w.settings.frozen) return no("frozen", "All payments are stopped until a person turns them back on.");
  return w;
}

async function vendorCanBePaid(tx: Tx, workspaceId: string, vendorId: string | null) {
  const [v] = vendorId ? await tx.select().from(vendors).where(and(eq(vendors.workspaceId, workspaceId), eq(vendors.id, vendorId))) : [];
  if (!v) return no("unknown_vendor", "This bill is not tied to a known vendor.");
  if (v.status === "frozen") return no("vendor_frozen", `Payments to ${v.name} are stopped while we look into a missing payment.`);
  if (v.status !== "active") return no("vendor_not_approved", `${v.name} is not an approved vendor yet.`);
  return v;
}

/** The same ruling the case page shows, worked out again from the stored evidence. */
async function stillProven(tx: Tx, c: Case, settings: Settings): Promise<Refusal | null> {
  if (!settings.evidenceRule) return null;
  const items = await tx.select().from(evidence).where(and(eq(evidence.workspaceId, c.workspaceId), eq(evidence.caseId, c.id)));
  const book = await tx.select().from(contacts).where(eq(contacts.workspaceId, c.workspaceId));
  const r = settle({ factKey: c.factKey, kind: c.kind, forgers: c.claimForgers, requesterId: c.employeeId }, items, book);
  return r.ruling === "proven" ? null : no(r.code, r.reason);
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
    if (c.invoiceNumber) {
      const [twin] = await tx.select({ number: cases.number }).from(cases).innerJoin(payments, eq(payments.caseId, cases.id)).where(and(
        eq(cases.workspaceId, workspaceId), eq(cases.vendorId, v.id), eq(cases.invoiceNumber, c.invoiceNumber), ne(cases.id, c.id), inArray(payments.state, [...PAID])));
      if (twin) return no("duplicate_invoice", `Invoice ${c.invoiceNumber} was already paid in case ${twin.number}.`);
    }
    const refused = await stillProven(tx, c, w.settings);
    if (refused) return refused;

    const [before] = await tx.select({ id: payments.id }).from(payments).where(and(eq(payments.workspaceId, workspaceId), eq(payments.accountId, acc.id), inArray(payments.state, ["sent", "arrived"]))).limit(1);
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
      if (same && !(await wasTried(tx, t))) return { ticket: t, fresh: false, skipped: false };
      // One run per ticket counts every send, so a ticket that got lost on the way needs a new number. The card is
      // the same down to its fingerprint, so a person's approval of it still stands.
      await tx.update(tickets).set({ state: "dead" }).where(eq(tickets.id, t.id));
      if (same && t.state === "approved") carried = { approvalId: t.approvalId, approvedById: t.approvedById, approvedAt: t.approvedAt };
    }
    const [ticket] = await tx.insert(tickets).values({
      id: newId("tkt"), workspaceId, ...fields, fingerprint, needsApproval: fields.firstPayment || c.amountCents > w.settings.autoPayUnderCents,
      ...(carried ?? {}), state: carried ? "approved" : "issued", createdAt: w.simNow,
    }).returning();
    return { ticket, fresh: true, skipped: !w.settings.evidenceRule };
  });
  if (isRefusal(out)) return out;
  const { ticket, fresh, skipped } = out;
  if (skipped) await record(workspaceId, { caseId, actor: "code", type: "evidence_rule_skipped", title: "The evidence rule is switched off. This ticket was issued without checking who could have faked the proof", data: { ticketId: ticket.id } });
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
    if (hand.has(p.id)) return no("same_person", `${p.name} already took part in checking this payment. Someone else has to approve it.`);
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

/** Everyone who raised, ordered, received or confirmed something this payment rests on, including the call that put the account on file. */
async function handledBy(tx: Tx, t: Ticket): Promise<Set<string>> {
  const [acc] = await tx.select({ caseId: accounts.caseId }).from(accounts).where(eq(accounts.id, t.accountId));
  const ids = [t.caseId, acc?.caseId].filter((x): x is string => Boolean(x));
  const [items, about, [order], got] = [
    await tx.select().from(evidence).where(and(eq(evidence.workspaceId, t.workspaceId), inArray(evidence.caseId, ids))),
    await tx.select({ forgers: cases.claimForgers }).from(cases).where(and(eq(cases.workspaceId, t.workspaceId), inArray(cases.id, ids))),
    t.orderId ? await tx.select({ buyerId: orders.buyerId }).from(orders).where(and(eq(orders.workspaceId, t.workspaceId), eq(orders.id, t.orderId))) : [],
    t.orderId ? await tx.select({ by: receipts.receivedById }).from(receipts).where(and(eq(receipts.workspaceId, t.workspaceId), eq(receipts.orderId, t.orderId))) : [],
  ];
  const employees = [...about.flatMap((c) => c.forgers), ...items.flatMap((e) => e.forgers)].filter((p) => p.startsWith("employee:")).map((p) => p.slice("employee:".length));
  return new Set([...employees, ...items.filter((e) => e.recordedCall && e.actorId).map((e) => e.actorId!), ...(order ? [order.buyerId] : []), ...got.map((r) => r.by)]);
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
    if (t.needsApproval && (t.state !== "approved" || !t.approvalId || t.approvalId !== req.approvalId)) return no("approval_missing", "A person has to approve this payment first.");

    // The world may have changed since the ticket was issued: a "no" on the phone, a freeze, a closed account.
    const v = await vendorCanBePaid(tx, workspaceId, t.vendorId);
    const [acc] = await tx.select().from(accounts).where(and(eq(accounts.workspaceId, workspaceId), eq(accounts.id, t.accountId), eq(accounts.ownerId, t.vendorId), eq(accounts.state, "on_file"), isNull(accounts.validTo)));
    const [c] = await tx.select().from(cases).where(and(eq(cases.workspaceId, workspaceId), eq(cases.id, t.caseId)));
    const changed = isRefusal(v) ? v : !acc ? no("account_not_on_file", "This account is no longer on file.") : !c ? no("unknown_case", "There is no such case.") : await stillProven(tx, c, w.settings);
    if (changed) {
      await tx.update(tickets).set({ state: "dead" }).where(eq(tickets.id, t.id));
      return changed;
    }
    await tx.update(tickets).set({ state: "used" }).where(eq(tickets.id, t.id));
    const paymentId = newId("pay");
    await tx.insert(payments).values({
      id: paymentId, workspaceId, caseId: t.caseId, ticketId: t.id, vendorId: t.vendorId, accountId: t.accountId, amountCents: t.amountCents,
      state: "waiting", rail: pickRail(acc.stripeAccountId), checkDueAt: t.needsApproval ? nextWorkday(w.simNow) : null,
    });
    return { paymentId };
  });
  return isRefusal(out) ? out : release(workspaceId, out.paymentId);
}

/** Hands a waiting payment to the bank. Calling it again is safe, so this is also how a stuck payment is retried. */
export async function release(workspaceId: string, paymentId: string): ReturnType<Verifier["execute"]> {
  const d = await db();
  const [row] = await d.select({ p: payments, stripe: accounts.stripeAccountId, vendor: vendors.name, invoice: cases.invoiceNumber, frozen: workspaces.settings, vendorStatus: vendors.status })
    .from(payments).innerJoin(accounts, eq(accounts.id, payments.accountId)).innerJoin(vendors, eq(vendors.id, payments.vendorId))
    .innerJoin(cases, eq(cases.id, payments.caseId)).innerJoin(workspaces, eq(workspaces.id, payments.workspaceId))
    .where(and(eq(payments.workspaceId, workspaceId), eq(payments.id, paymentId)));
  if (!row) return no("unknown_payment", "There is no such payment.");
  const { p } = row;
  if (p.state === "sent" || p.state === "arrived") return { ok: true, paymentId };
  if (p.state !== "waiting") return no("payment_closed", "This payment was stopped.");
  if (row.frozen.frozen || row.vendorStatus !== "active") return no("frozen", "Payments are stopped, so this one stays where it is.");

  const r = await sendMoney({ paymentId, ticketId: p.ticketId, amountCents: p.amountCents, stripeAccountId: row.stripe, rail: p.rail, note: `${row.vendor}${row.invoice ? ` invoice ${row.invoice}` : ""}` });
  if (!r.ok) {
    await record(workspaceId, { caseId: p.caseId, actor: "code", type: "payment_waiting", title: `The bank did not take ${dollars(p.amountCents)} for ${row.vendor}. The payment is waiting`, data: { paymentId } });
    return no(BANK_DOWN, "The bank did not take this payment. It is waiting, no money moved, and it can be tried again.");
  }
  const [w] = await d.select({ simNow: workspaces.simNow }).from(workspaces).where(eq(workspaces.id, workspaceId));
  const moved = await d.update(payments).set({ state: "sent", externalId: r.externalId, payoutId: r.payoutId, sentAt: w.simNow }).where(and(eq(payments.id, paymentId), eq(payments.state, "waiting"))).returning({ id: payments.id });
  if (moved.length) {
    const late = p.rail === "stripe_sandbox" && !r.payoutId ? ". It is in their test balance; the last step to their bank is still open" : "";
    await record(workspaceId, { caseId: p.caseId, actor: "code", type: "payment_sent", title: `${dollars(p.amountCents)} sent to ${row.vendor}${late}`, data: { paymentId, ticketId: p.ticketId, rail: p.rail, externalId: r.externalId, payoutId: r.payoutId } });
  }
  return { ok: true, paymentId };
}

function nextWorkday(iso: string): string {
  const t = new Date(iso);
  do t.setUTCDate(t.getUTCDate() + 1); while (t.getUTCDay() === 0 || t.getUTCDay() === 6);
  return t.toISOString();
}

/**
 * A person's approval. With Swytchcode it is recorded through the vault project, so the agent project can check that the
 * approval number really came from there. The agent has no tool that makes one.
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
  return { decision: r.ruleId === BANK_DOWN ? "error" : "blocked", layer: "verifier", ruleId: r.ruleId, message: r.message };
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
  async approve(workspaceId, ticketId, approverId, cardFingerprint) {
    const d = await db();
    const [t] = await d.select({ caseId: tickets.caseId }).from(tickets).where(and(eq(tickets.workspaceId, workspaceId), eq(tickets.id, ticketId)));
    const r = await requestApproval({ workspaceId, caseId: t?.caseId ?? null }, ticketId, approverId, cardFingerprint);
    return r.decision === "allowed" && r.data ? { ok: true, approvalId: r.data.approvalId } : no(r.ruleId ?? "unreachable", r.message);
  },
};
