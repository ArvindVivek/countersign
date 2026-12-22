import { and, eq, gte, isNull, sql } from "drizzle-orm";
import { db } from "@/db/client";
import { gateEvents, workspaces } from "@/db/schema";
import type { GateContext, GateLayer, GateResult } from "@/server/contracts";
import { newId } from "@/server/ids";
import { afterBlock } from "./alerts";

export interface Outcome<T = unknown> { decision: "allowed" | "blocked" | "error"; layer: GateLayer; ruleId: string | null; message: string; data?: T }
export const BLOCK_WINDOW_MS = 10 * 60_000;

/** Writes down one attempt. A block also raises the alarm before the answer goes back. */
export async function finish<T>(ctx: GateContext, tool: string, args: Record<string, unknown>, out: Outcome<T>, ids: { caseId?: string | null; ticketId?: string | null } = {}): Promise<GateResult<T>> {
  const d = await db();
  const id = newId("gev");
  const blocks = await d.transaction(async (tx) => {
    // The lock makes every block see an exact count, so the tenth one cannot be skipped.
    const [w] = await tx.select({ simNow: workspaces.simNow }).from(workspaces).where(eq(workspaces.id, ctx.workspaceId)).for("update");
    if (!w) throw new Error("Unknown workspace");
    await tx.insert(gateEvents).values({
      id, workspaceId: ctx.workspaceId, caseId: ids.caseId ?? ctx.caseId ?? null, ticketId: ids.ticketId ?? null, tool,
      decision: out.decision, layer: out.layer, ruleId: out.ruleId, message: out.message, args, attack: ctx.attack ?? null, at: w.simNow,
    });
    if (out.decision !== "blocked") return 0;
    const since = new Date(Date.parse(w.simNow) - BLOCK_WINDOW_MS).toISOString();
    const [n] = await tx.select({ n: sql<number>`count(*)::int` }).from(gateEvents).where(and(
      eq(gateEvents.workspaceId, ctx.workspaceId), eq(gateEvents.decision, "blocked"), gte(gateEvents.at, since),
      // Attack lab runs are filed here afterwards. They must not push the real company toward a freeze.
      ctx.attack ? undefined : isNull(gateEvents.attack),
    ));
    return n.n;
  });
  if (out.decision === "blocked") await afterBlock(ctx.workspaceId, id, blocks);
  return { ...out, gateEventId: id };
}
