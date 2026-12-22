import { and, eq, inArray } from "drizzle-orm";
import { settle } from "@/core/settle";
import type { RulingResult } from "@/core/types";
import type { Db } from "@/db/client";
import { accounts, cases, contacts, evidence, orders, receipts } from "@/db/schema";

/** Everything here reads through the handle it is given, so a caller that holds the workspace lock sees one settled moment. */
type Reader = Pick<Db, "select">;
type Case = typeof cases.$inferSelect;

/** The same ruling the case page shows, worked out again from the stored evidence. */
export async function settleStored(d: Reader, c: Case): Promise<{ ruling: RulingResult; items: (typeof evidence.$inferSelect)[]; book: (typeof contacts.$inferSelect)[] }> {
  const items = await d.select().from(evidence).where(and(eq(evidence.workspaceId, c.workspaceId), eq(evidence.caseId, c.id)));
  const book = await d.select().from(contacts).where(eq(contacts.workspaceId, c.workspaceId));
  return { ruling: settle({ factKey: c.factKey, kind: c.kind, forgers: c.claimForgers, requesterId: c.employeeId }, items, book), items, book };
}

/**
 * Everyone who raised, ordered, received or confirmed something this payment rests on, including the call that put the
 * account on file. `callers` are the ones who made such a call.
 */
export async function handledBy(d: Reader, p: { workspaceId: string; caseId: string; accountId: string; orderId: string | null }): Promise<{ all: Set<string>; callers: Set<string> }> {
  const [acc] = await d.select({ caseId: accounts.caseId }).from(accounts).where(and(eq(accounts.workspaceId, p.workspaceId), eq(accounts.id, p.accountId)));
  const ids = [p.caseId, acc?.caseId].filter((x): x is string => Boolean(x));
  const found = await d.select().from(evidence).where(and(eq(evidence.workspaceId, p.workspaceId), inArray(evidence.caseId, ids)));
  // Our own code looks up past payments, so nobody took part in that.
  const items = found.filter((e) => e.kind !== "payment_history");
  const about = await d.select({ forgers: cases.claimForgers }).from(cases).where(and(eq(cases.workspaceId, p.workspaceId), inArray(cases.id, ids)));
  const [order] = p.orderId ? await d.select({ buyerId: orders.buyerId }).from(orders).where(and(eq(orders.workspaceId, p.workspaceId), eq(orders.id, p.orderId))) : [];
  const got = p.orderId ? await d.select({ by: receipts.receivedById }).from(receipts).where(and(eq(receipts.workspaceId, p.workspaceId), eq(receipts.orderId, p.orderId))) : [];
  const employees = [...about.flatMap((c) => c.forgers), ...items.flatMap((e) => e.forgers)].filter((x) => x.startsWith("employee:")).map((x) => x.slice("employee:".length));
  const called = items.filter((e) => e.recordedCall && e.actorId);
  return {
    all: new Set([...employees, ...called.map((e) => e.actorId!), ...(order ? [order.buyerId] : []), ...got.map((r) => r.by)]),
    callers: new Set(called.filter((e) => e.kind === "phone_call").map((e) => e.actorId!)),
  };
}
