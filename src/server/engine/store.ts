import { and, asc, desc, eq, inArray, max, notInArray } from "drizzle-orm";
import type { CaseStatus, Claim, Contact, Evidence, Fact } from "@/core/types";
import { db } from "@/db/client";
import { accounts, cases, contacts, evidence, facts, journal, messages, people, tickets, vendors, workspaces } from "@/db/schema";
import { newId } from "@/server/ids";
import { record } from "@/server/journal";
import { phoneText } from "@/server/seed/company";

export type CaseRow = typeof cases.$inferSelect;
export type AccountRow = typeof accounts.$inferSelect;
export type TicketRow = typeof tickets.$inferSelect;
export type PersonRow = typeof people.$inferSelect;
export type MessageRow = typeof messages.$inferSelect;
export type WorkspaceRow = typeof workspaces.$inferSelect;

export const CLOSED: CaseStatus[] = ["paid", "done", "rejected", "recovering"];
export const isOpen = (c: { status: CaseStatus }) => !CLOSED.includes(c.status);
export const usd = (cents: number) => (cents / 100).toLocaleString("en-US", { style: "currency", currency: "USD" });
export const digits = (s: string) => s.replace(/\D/g, "");

export const contactText = (c: Pick<Contact, "channel" | "value">) => (c.channel === "phone" ? phoneText(c.value) : c.value);
/** Every contact a change would add stands in the fact itself, so a yes covers exactly those and no other. */
export const contactKey = (ownerId: string, ids: string[]) => `${ownerId}.contact=${ids.join(",") || "unknown"}`;
export const namedContacts = (c: { factKey: string }) => c.factKey.slice(c.factKey.indexOf("=") + 1).split(",");

export async function workspace(ws: string): Promise<WorkspaceRow> {
  const [w] = await (await db()).select().from(workspaces).where(eq(workspaces.id, ws));
  if (!w) throw new Error(`No workspace ${ws}`);
  return w;
}
export const now = async (ws: string) => new Date((await workspace(ws)).simNow).toISOString();

export async function getCase(ws: string, caseId: string): Promise<CaseRow | null> {
  const [c] = await (await db()).select().from(cases).where(and(eq(cases.workspaceId, ws), eq(cases.id, caseId)));
  return c ?? null;
}
export async function getPerson(ws: string, id: string): Promise<PersonRow | null> {
  const [p] = await (await db()).select().from(people).where(and(eq(people.workspaceId, ws), eq(people.id, id)));
  return p ?? null;
}
export async function personWithRole(ws: string, ...roles: PersonRow["role"][]): Promise<PersonRow | null> {
  const all = await (await db()).select().from(people).where(and(eq(people.workspaceId, ws), inArray(people.role, roles)));
  return roles.map((r) => all.find((p) => p.role === r)).find(Boolean) ?? null;
}
export const contactsOf = async (ws: string, ownerId: string): Promise<Contact[]> =>
  (await db()).select().from(contacts).where(and(eq(contacts.workspaceId, ws), eq(contacts.ownerId, ownerId))).orderBy(asc(contacts.validFrom));
export const accountsOf = async (ws: string, ownerId: string): Promise<AccountRow[]> =>
  (await db()).select().from(accounts).where(and(eq(accounts.workspaceId, ws), eq(accounts.ownerId, ownerId)));
/** Several checks share one moment, so kind and label break the tie: the same case always reads the same way to the models. */
export const evidenceOf = async (ws: string, caseId: string): Promise<Evidence[]> =>
  (await db()).select().from(evidence).where(and(eq(evidence.workspaceId, ws), eq(evidence.caseId, caseId))).orderBy(asc(evidence.at), asc(evidence.kind), asc(evidence.label), asc(evidence.id));
export const factsOf = async (ws: string): Promise<Fact[]> => (await db()).select().from(facts).where(eq(facts.workspaceId, ws));

export async function liveTicket(ws: string, caseId: string): Promise<TicketRow | null> {
  const [t] = await (await db()).select().from(tickets)
    .where(and(eq(tickets.workspaceId, ws), eq(tickets.caseId, caseId), inArray(tickets.state, ["issued", "approved"]))).orderBy(desc(tickets.createdAt)).limit(1);
  return t ?? null;
}
export async function killTickets(ws: string, caseIds: string[]): Promise<void> {
  if (caseIds.length) await (await db()).update(tickets).set({ state: "dead" })
    .where(and(eq(tickets.workspaceId, ws), inArray(tickets.caseId, caseIds), inArray(tickets.state, ["issued", "approved"])));
}

/** Everything a step needs about one case, read fresh so a run can stop and resume anywhere. */
export async function load(ws: string, caseId: string) {
  const d = await db();
  const c = await getCase(ws, caseId);
  if (!c) throw new Error(`No case ${caseId}`);
  const ownerId = c.vendorId ?? c.employeeId;
  const [w, ev, own, acc, vendor, employee, mail] = await Promise.all([
    workspace(ws), evidenceOf(ws, caseId), ownerId ? contactsOf(ws, ownerId) : [], ownerId ? accountsOf(ws, ownerId) : [],
    c.vendorId ? d.select().from(vendors).where(eq(vendors.id, c.vendorId)).then((r) => r[0] ?? null) : null,
    c.employeeId ? getPerson(ws, c.employeeId) : null,
    d.select().from(messages).where(and(eq(messages.workspaceId, ws), eq(messages.caseId, caseId))).orderBy(asc(messages.receivedAt)),
  ]);
  // A bank change that came with a bill points at a message filed under the bill.
  const message = mail.find((m) => m.id === c.messageId)
    ?? (c.messageId ? (await d.select().from(messages).where(and(eq(messages.workspaceId, ws), eq(messages.id, c.messageId))))[0] : undefined) ?? null;
  const claim: Claim = { factKey: c.factKey, kind: c.kind, forgers: c.claimForgers, requesterId: c.kind === "payroll_change" ? c.employeeId : null };
  return {
    w, c, ownerId, claim, evidence: ev, contacts: own, accounts: acc, vendor, employee, message, mail,
    onFile: acc.find((a) => a.state === "on_file") ?? null, proposed: acc.find((a) => a.id === c.accountId) ?? null,
    who: vendor?.name ?? employee?.name ?? message?.read?.vendorName ?? message?.fromName ?? "Unknown sender",
    at: new Date(w.simNow).toISOString(),
  };
}
export type Loaded = Awaited<ReturnType<typeof load>>;

/**
 * A finished case stays finished: a slower second run may not write over it. `replaces` names the finished states a caller
 * really means to move on from. False when nothing was written.
 */
export async function updateCase(ws: string, caseId: string, set: Partial<typeof cases.$inferInsert>, replaces: CaseStatus[] = []): Promise<boolean> {
  const keep = CLOSED.filter((s) => !replaces.includes(s));
  const rows = await (await db()).update(cases).set({ ...set, updatedAt: await now(ws) })
    .where(and(eq(cases.workspaceId, ws), eq(cases.id, caseId), keep.length ? notInArray(cases.status, keep) : undefined)).returning({ id: cases.id });
  return rows.length > 0;
}

export async function createCase(ws: string, c: Omit<typeof cases.$inferInsert, "id" | "workspaceId" | "number" | "status" | "signals" | "openedAt" | "updatedAt"> & { id?: string }): Promise<string> {
  const id = c.id ?? newId("case");
  await (await db()).transaction(async (tx) => {
    // The lock on the workspace row keeps two emails from taking the same case number.
    const [w] = await tx.select({ simNow: workspaces.simNow }).from(workspaces).where(eq(workspaces.id, ws)).for("update");
    const [top] = await tx.select({ n: max(cases.number) }).from(cases).where(eq(cases.workspaceId, ws));
    await tx.insert(cases).values({ ...c, id, workspaceId: ws, number: (top.n ?? 1000) + 1, status: "new", signals: [], openedAt: w.simNow, updatedAt: w.simNow });
  });
  return id;
}

/** One journal line per change. A resumed run that finds nothing new stays quiet. */
export async function note(ws: string, caseId: string, actor: string, type: string, title: string, data: Record<string, unknown> = {}): Promise<void> {
  const [last] = await (await db()).select({ title: journal.title }).from(journal)
    .where(and(eq(journal.workspaceId, ws), eq(journal.caseId, caseId), eq(journal.type, type))).orderBy(desc(journal.seq)).limit(1);
  if (last?.title !== title) await record(ws, { caseId, actor, type, title, data });
}

export function nextBusinessDay(iso: string): string {
  const d = new Date(iso);
  do d.setUTCDate(d.getUTCDate() + 1); while ([0, 6].includes(d.getUTCDay()));
  return d.toISOString();
}
