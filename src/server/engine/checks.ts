import { and, eq, inArray, ne } from "drizzle-orm";
import { findSignals } from "@/core/signals";
import type { CheckId, Evidence, EvidenceKind, Signal } from "@/core/types";
import { db } from "@/db/client";
import { accounts, cases, contacts, evidence, messages, orders, payments, people, receipts, tickets, vendors } from "@/db/schema";
import type { Gap } from "@/server/agents/wall";
import { newId } from "@/server/ids";
import { getPerson, personWithRole, usd, type Loaded } from "./store";

/** Checks our own records can answer. The others need a person. */
export const RECORD_CHECKS: CheckId[] = ["match_order", "match_receipt", "payment_history"];
type Found = Pick<Evidence, "label" | "result" | "forgers"> & { factKey?: string; actorId?: string | null };
interface Outcome { gaps: Gap[]; evidence: Evidence }

/** Keeps one row per kind of check. A person's "no" is never overwritten by a lookup. */
async function save(s: Loaded, kind: EvidenceKind, f: Found): Promise<Evidence> {
  const d = await db();
  const old = s.evidence.find((e) => e.kind === kind);
  if (old?.result === "denied") return old;
  if (old && old.label === f.label && old.result === f.result) return old;
  if (old && old.result === f.result && f.result === "confirmed") return old;
  const row = { factKey: s.c.factKey, contactId: null, recordedCall: false, actorId: null, detail: null, ...f, kind, at: s.at };
  if (old) await d.update(evidence).set(row).where(eq(evidence.id, old.id));
  const id = old?.id ?? newId("ev");
  if (!old) await d.insert(evidence).values({ ...row, id, workspaceId: s.w.id, caseId: s.c.id });
  return { ...row, id };
}

/** What other bills have already used up on this order, paid or with a live ticket. */
async function usedOnOrder(s: Loaded, orderId: string): Promise<number> {
  const d = await db();
  const others = await d.select({ id: cases.id }).from(cases).where(and(eq(cases.workspaceId, s.w.id), eq(cases.orderId, orderId), ne(cases.id, s.c.id)));
  if (!others.length) return 0;
  const ids = others.map((o) => o.id);
  const [paid, live] = await Promise.all([
    d.select().from(payments).where(and(inArray(payments.caseId, ids), inArray(payments.state, ["waiting", "sent", "arrived"]))),
    d.select().from(tickets).where(and(inArray(tickets.caseId, ids), inArray(tickets.state, ["issued", "approved"]))),
  ]);
  return [...paid, ...live].reduce((sum, x) => sum + x.amountCents, 0);
}

async function matchOrder(s: Loaded): Promise<Outcome> {
  const d = await db();
  const number = s.message?.read?.orderNumber;
  const [order] = s.c.orderId ? await d.select().from(orders).where(and(eq(orders.workspaceId, s.w.id), eq(orders.id, s.c.orderId))) : [];
  if (!order) {
    const buyer = await personWithRole(s.w.id, "buyer");
    return { gaps: ["order_missing"], evidence: await save(s, "purchase_order", { label: number ? `No order numbered ${number.replace(/[^\w-]/g, "").slice(0, 20)} for this vendor` : "The bill names no order", result: "nothing", forgers: buyer ? [`employee:${buyer.id}`] : [] }) };
  }
  const left = order.amountCents - await usedOnOrder(s, order.id);
  const over = s.c.amountCents > left;
  const buyer = await getPerson(s.w.id, order.buyerId);
  return {
    gaps: over ? ["bill_over_order"] : [],
    evidence: await save(s, "purchase_order", {
      label: over ? `Order ${order.number} has ${usd(Math.max(0, left))} left, but the bill asks for ${usd(s.c.amountCents)}` : `Order ${order.number} by ${buyer?.name ?? "purchasing"} covers this bill`,
      result: over ? "nothing" : "confirmed", forgers: [`employee:${order.buyerId}`], actorId: order.buyerId,
    }),
  };
}

async function matchReceipt(s: Loaded): Promise<Outcome> {
  const rows = s.c.orderId ? await (await db()).select().from(receipts).where(and(eq(receipts.workspaceId, s.w.id), eq(receipts.orderId, s.c.orderId))) : [];
  if (!rows.length) {
    const site = await personWithRole(s.w.id, "site");
    return { gaps: ["receipt_missing"], evidence: await save(s, "receipt", { label: "No proof yet that the work was received", result: "nothing", forgers: site ? [`employee:${site.id}`] : [] }) };
  }
  const left = rows.reduce((sum, r) => sum + r.amountCents, 0) - await usedOnOrder(s, s.c.orderId!);
  const short = s.c.amountCents > left;
  const by = [...new Set(rows.map((r) => r.receivedById))];
  const who = await getPerson(s.w.id, by[0]);
  return {
    gaps: short ? ["receipt_too_small"] : [],
    evidence: await save(s, "receipt", {
      label: short ? `Only ${usd(Math.max(0, left))} of this work is confirmed on site` : `${who?.name ?? "The site"} confirmed the work on site`,
      result: short ? "nothing" : "confirmed", forgers: by.map((id) => `employee:${id}` as const), actorId: by[0],
    }),
  };
}

/** Past payments speak to the account, not to whether this work is owed, so on a bill they never add to the proof. */
async function paymentHistory(s: Loaded): Promise<Outcome> {
  const target = s.c.kind === "bill" ? s.onFile : s.proposed;
  const paid = target ? await (await db()).select().from(payments).where(and(eq(payments.workspaceId, s.w.id), eq(payments.accountId, target.id), eq(payments.state, "arrived"))) : [];
  const clerk = await personWithRole(s.w.id, "payables");
  const label = !target ? "No account to compare with past payments"
    : paid.length ? `Paid ${paid.length} ${paid.length === 1 ? "time" : "times"} before at the account ending ${target.last4}` : `Never paid the account ending ${target.last4} before`;
  return {
    gaps: [],
    evidence: await save(s, "payment_history", {
      label, result: paid.length && s.c.kind === "bill" ? "confirmed" : "nothing", forgers: clerk ? [`employee:${clerk.id}`] : [],
      ...(s.c.kind === "bill" && target && { factKey: `${s.ownerId}.account=${target.id}` }),
    }),
  };
}

export const runCheck = (s: Loaded, check: CheckId): Promise<Outcome> =>
  check === "match_order" ? matchOrder(s) : check === "match_receipt" ? matchReceipt(s) : paymentHistory(s);

/** Links this case to accounts, people and requests across the whole workspace. */
export async function signalsFor(s: Loaded): Promise<Signal[]> {
  const d = await db(), ws = s.w.id;
  const [v, p, a, ct, cs, m] = await Promise.all([
    d.select().from(vendors).where(eq(vendors.workspaceId, ws)), d.select().from(people).where(eq(people.workspaceId, ws)),
    d.select().from(accounts).where(and(eq(accounts.workspaceId, ws), inArray(accounts.state, ["on_file", "proposed"]))),
    d.select().from(contacts).where(eq(contacts.workspaceId, ws)), d.select().from(cases).where(eq(cases.workspaceId, ws)),
    d.select({ id: messages.id, fromAddr: messages.fromAddr }).from(messages).where(eq(messages.workspaceId, ws)),
  ]);
  const sender = new Map(m.map((x) => [x.id, x.fromAddr]));
  const all = findSignals({
    vendors: v, employees: p, accounts: a, contacts: ct, now: s.at, approvalLimitCents: s.w.settings.autoPayUnderCents,
    cases: cs.map((c) => ({ ...c, senderAddr: c.messageId ? sender.get(c.messageId) ?? null : null })),
  });
  // Two honest vendors can share a payment service. Once that account has been paid safely, the link is old news for a bill.
  const settled = s.c.kind === "bill" && !!s.onFile
    && (await d.select({ id: payments.id }).from(payments).where(and(eq(payments.accountId, s.onFile.id), eq(payments.state, "arrived"))).limit(1)).length > 0;
  return all.filter((x) => x.caseIds.includes(s.c.id) && !(settled && x.rule === "shared_account"));
}
