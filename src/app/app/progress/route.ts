import { and, count, desc, eq, gt, inArray, max, sql } from "drizzle-orm";
import type { NextRequest } from "next/server";
import { db } from "@/db/client";
import { gateEvents, journal, workspaces } from "@/db/schema";
import { currentWorkspaceId } from "@/server/workspace";
import type { ProgressReply } from "@/ui/lib/use-progress";

const reply = (body: ProgressReply, status = 200) => Response.json(body, { status, headers: { "cache-control": "no-store" } });

/**
 * What the server has written down since `after`, read while a server action is still running. Next holds router.refresh()
 * back until the action ends, so the screen has to ask for this on its own. Without `after` it only says where the journal stands.
 */
export async function GET(req: NextRequest) {
  const ws = await currentWorkspaceId();
  if (!ws) return reply({ seq: 0, done: 0, title: null, calls: [] }, 404);
  const d = await db();
  const after = /^\d{1,15}$/.exec(req.nextUrl.searchParams.get("after") ?? "")?.[0];
  // An attack runs in a small company of its own. Its calls are filed under that company until the attack ends.
  const labs = (await d.select({ id: workspaces.id }).from(workspaces).where(sql`starts_with(${workspaces.id}, ${`${ws}_lab_`})`)).map((w) => w.id);
  const calls = labs.length
    ? await d.select({ id: gateEvents.id, tool: gateEvents.tool, message: gateEvents.message }).from(gateEvents).where(inArray(gateEvents.workspaceId, labs)).limit(200) : [];
  if (!after) {
    const [top] = await d.select({ seq: max(journal.seq) }).from(journal).where(eq(journal.workspaceId, ws));
    return reply({ seq: top?.seq ?? 0, done: 0, title: null, calls });
  }
  const since = and(eq(journal.workspaceId, ws), gt(journal.seq, Number(after)));
  const [[newest], [total]] = await Promise.all([
    d.select({ seq: journal.seq, title: journal.title }).from(journal).where(since).orderBy(desc(journal.seq)).limit(1),
    d.select({ n: count() }).from(journal).where(since),
  ]);
  return reply({ seq: newest?.seq ?? Number(after), done: Number(total.n), title: newest?.title ?? null, calls });
}
