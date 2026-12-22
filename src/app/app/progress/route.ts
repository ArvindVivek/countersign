import type { NextRequest } from "next/server";
import type { LiveReply } from "@/server/contracts";
import { liveCase, liveSince } from "@/server/live";
import { currentWorkspaceId } from "@/server/workspace";

const reply = (body: LiveReply, status = 200) => Response.json(body, { status, headers: { "cache-control": "no-store" } });
const digits = (v: string | null) => (/^\d{1,15}$/.test(v ?? "") ? Number(v) : null);

/**
 * What the server has written down since `after`, read while a server action is still running. Next holds router.refresh()
 * back until the action ends, so the screen has to ask for this on its own. With `case`, one request from its start.
 */
export async function GET(req: NextRequest) {
  const ws = await currentWorkspaceId();
  if (!ws) return reply({ seq: 0, events: [], gate: [] }, 404);
  const q = req.nextUrl.searchParams, one = digits(q.get("case"));
  return reply(one === null ? await liveSince(ws, digits(q.get("after"))) : await liveCase(ws, one));
}
