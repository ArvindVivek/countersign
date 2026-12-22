import { and, count, eq, gt, inArray, like, lt, ne, not } from "drizzle-orm";
import { db } from "@/db/client";
import * as t from "@/db/schema";

const HOUR = 3_600_000, DAY = 24 * HOUR;
const since = (ms: number) => new Date(Date.now() - ms).toISOString();

/**
 * Real model calls, counted in the database so the limit holds however many servers run. 60 an hour is about fifteen
 * emails for one visitor. 3,000 a day for everyone costs about $1 at the listed Gemma price, so a flood cannot run up a bill.
 */
export const MODEL_LIMITS = { perWorkspaceHour: 60, everyoneDay: 3000 };
export async function mayAskModel(ws: string): Promise<boolean> {
  const d = await db(), live = and(ne(t.modelCalls.mode, "recorded"), ne(t.modelCalls.model, "rules")); // failed calls count too
  const [[mine], [all]] = await Promise.all([
    d.select({ n: count() }).from(t.modelCalls).where(and(live, eq(t.modelCalls.workspaceId, ws), gt(t.modelCalls.at, since(HOUR)))),
    d.select({ n: count() }).from(t.modelCalls).where(and(live, gt(t.modelCalls.at, since(DAY)))),
  ]);
  return Number(mine.n) < MODEL_LIMITS.perWorkspaceHour && Number(all.n) < MODEL_LIMITS.everyoneDay;
}

const IS_LAB = like(t.workspaces.id, "%\\_lab\\_%");
/** Practice companies opened in the last hour. The attack lab's own throwaway companies do not count. */
export async function startedLastHour(): Promise<number> {
  const [r] = await (await db()).select({ n: count() }).from(t.workspaces).where(and(gt(t.workspaces.createdAt, since(HOUR)), not(IS_LAB)));
  return Number(r.n);
}

const OWNED = [t.alerts, t.gateEvents, t.modelCalls, t.journal, t.payments, t.tickets, t.evidence, t.receipts, t.orders, t.facts, t.messages, t.cases, t.accounts, t.contacts, t.vendors, t.people];
/** Clears practice companies nobody can open any more: the cookie lasts a week. Model calls from the last day stay inside the count above. */
export async function sweepOld(limit = 20): Promise<number> {
  const d = await db();
  const old = await d.select({ id: t.workspaces.id }).from(t.workspaces).where(and(eq(t.workspaces.mode, "demo"), lt(t.workspaces.createdAt, since(8 * DAY)))).limit(limit);
  if (!old.length) return 0;
  const ids = old.map((w) => w.id);
  await d.transaction(async (tx) => {
    for (const table of OWNED) await tx.delete(table).where(inArray(table.workspaceId, ids));
    await tx.delete(t.workspaces).where(inArray(t.workspaces.id, ids));
  });
  return ids.length;
}
