import { and, desc, eq } from "drizzle-orm";
import { createHmac } from "node:crypto";
import { nanoid } from "nanoid";
import { db } from "@/db/client";
import { journal, workspaces } from "@/db/schema";

const GENESIS = "0".repeat(64);
/** Key order must not change the fingerprint, because Postgres jsonb does not keep it. */
export function stable(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(stable).join(",")}]`;
  if (v && typeof v === "object")
    return `{${Object.entries(v).filter(([, x]) => x !== undefined).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, x]) => `${JSON.stringify(k)}:${stable(x)}`).join(",")}}`;
  return JSON.stringify(v ?? null);
}
/** The server's key seals each entry, so someone who can only write to the database cannot rewrite the chain and make it fit again. */
const sealKey = () => `journal:${process.env.APP_SECRET ?? "practice"}`;
export function entryHash(prev: string, e: { id: string; caseId: string | null; actor: string; type: string; title: string; data: unknown; at: string }): string {
  const at = new Date(e.at).toISOString();
  return createHmac("sha256", sealKey()).update(prev + stable({ id: e.id, caseId: e.caseId, actor: e.actor, type: e.type, title: e.title, data: e.data, at })).digest("hex");
}

interface Entry { caseId?: string | null; actor: string; type: string; title: string; data?: Record<string, unknown>; at?: string }
type Tx = Parameters<Parameters<Awaited<ReturnType<typeof db>>["transaction"]>[0]>[0];
/** Adds one entry. Each entry locks the one before it, so an edited row shows up when the chain is checked. */
export async function record(workspaceId: string, e: Entry): Promise<void> {
  await (await db()).transaction((tx) => recordIn(tx, workspaceId, e));
}
/** The same, inside a transaction that already runs. */
export async function recordIn(tx: Tx, workspaceId: string, e: Entry): Promise<void> {
  // The row lock keeps two writers in one workspace from chaining onto the same parent.
  const [w] = await tx.select({ simNow: workspaces.simNow }).from(workspaces).where(eq(workspaces.id, workspaceId)).for("update");
  const [last] = await tx.select({ hash: journal.hash }).from(journal).where(and(eq(journal.workspaceId, workspaceId))).orderBy(desc(journal.seq)).limit(1);
  const row = { id: `jr_${nanoid(10)}`, caseId: e.caseId ?? null, actor: e.actor, type: e.type, title: e.title, data: JSON.parse(JSON.stringify(e.data ?? {})), at: new Date(e.at ?? w.simNow).toISOString() };
  const prevHash = last?.hash ?? GENESIS;
  await tx.insert(journal).values({ ...row, workspaceId, prevHash, hash: entryHash(prevHash, row) });
}
