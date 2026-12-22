import { and, asc, count, desc, eq, gt, inArray, isNotNull, max, notInArray, or, sql } from "drizzle-orm";
import { traceChain, trustedPhone } from "@/core/chain";
import type { Contact, Party, Ruling, UnwindItem } from "@/core/types";
import { db } from "@/db/client";
import { accounts, cases, contacts, gateEvents, journal, messages, modelCalls, payments, people, vendors, workspaces } from "@/db/schema";
import type { AgentStats, LiveCall, LiveEvent, LiveReply } from "@/server/contracts";

/** The verifier writes these down too. The engine's own line says the same thing, and one picture is enough. */
const QUIET = new Set(["ticket_issued", "ticket_approved", "payment_sent", "payment_sending"]);
const MOST = 400;

type Row = typeof journal.$inferSelect;
const text = (v: unknown) => (typeof v === "string" ? v : null);
const only = (ids: (string | null)[]) => [...new Set(ids.filter((x): x is string => !!x))];

/** Turns journal rows into things a screen can draw. Everything here was written down by the engine; nothing is made up. */
async function draw(ws: string, rows: Row[]): Promise<LiveEvent[]> {
  const kept = rows.filter((r) => !QUIET.has(r.type));
  if (!kept.length) return [];
  const d = await db();
  const caseIds = only(kept.map((r) => r.caseId)), paymentIds = only(kept.map((r) => text(r.data.paymentId)));
  const [team, book, known, banks, sent, firms, [space]] = await Promise.all([
    d.select().from(people).where(eq(people.workspaceId, ws)),
    d.select().from(contacts).where(eq(contacts.workspaceId, ws)),
    caseIds.length ? d.select().from(cases).where(and(eq(cases.workspaceId, ws), inArray(cases.id, caseIds))) : [],
    d.select().from(accounts).where(eq(accounts.workspaceId, ws)),
    paymentIds.length ? d.select().from(payments).where(and(eq(payments.workspaceId, ws), inArray(payments.id, paymentIds))) : [],
    d.select({ id: vendors.id, name: vendors.name }).from(vendors).where(eq(vendors.workspaceId, ws)),
    d.select({ mode: workspaces.mode }).from(workspaces).where(eq(workspaces.id, ws)),
  ]);
  const mailIds = only([...kept.map((r) => text(r.data.messageId)), ...known.map((c) => c.messageId)]);
  const mail = mailIds.length ? await d.select().from(messages).where(and(eq(messages.workspaceId, ws), inArray(messages.id, mailIds))) : [];
  const book_ = book as Contact[];

  return kept.map((r) => {
    const c = known.find((x) => x.id === r.caseId), who = team.find((p) => p.id === r.actor);
    const e: LiveEvent = { id: r.id, seq: r.seq, actor: who ? "person" : r.actor, type: r.type, title: r.title, caseNumber: c?.number ?? null, caseTitle: c?.title ?? null, at: new Date(r.at).toISOString() };
    if (who) e.person = { name: who.name, hue: who.hue };
    const m = r.type === "read" ? mail.find((x) => x.id === r.data.messageId) : r.type === "story" ? mail.find((x) => x.id === c?.messageId) : undefined;
    if (m) e.mail = { fromName: m.fromName, fromAddr: m.fromAddr, subject: m.subject, body: m.body, read: m.read };
    const p = sent.find((x) => x.id === r.data.paymentId), bank = banks.find((a) => a.id === p?.accountId);
    if (r.type === "paid" && p && bank) e.money = { cents: p.amountCents, bankName: bank.bankName, last4: bank.last4 };
    if (space?.mode === "demo") {
      const vendorName = firms.find((v) => v.id === (p?.vendorId ?? c?.vendorId))?.name ?? c?.title ?? "them";
      const nameOf = (x: { label: string } | null | undefined) => x?.label.split(",")[0] ?? vendorName;
      const to = book_.find((x) => x.id === r.data.contactId);
      const outcome = r.data.outcome as LiveCall["outcome"] | undefined;
      if (r.type === "call" && c && to && outcome) {
        e.call = {
          callerName: who?.name ?? "A colleague", calleeName: nameOf(to), number: to.value, vendorName, kind: c.kind, outcome, amountCents: c.amountCents,
          trusted: typeof r.data.trusted === "boolean" ? r.data.trusted : traceChain(to.id, book_).unbroken, last4: banks.find((a) => a.id === c.accountId)?.last4 ?? null,
        };
      } else if ((r.type === "missing" || r.type === "arrived") && p) {
        const phone = trustedPhone(p.vendorId, book_);
        if (phone) e.call = { callerName: who?.name ?? "A colleague", calleeName: nameOf(phone), number: phone.value, vendorName, kind: "receipt", outcome: r.type === "arrived" ? "confirmed" : "denied", trusted: true, last4: bank?.last4 ?? null, amountCents: p.amountCents };
      }
    }
    if (r.type === "ruling") e.ruling = { ruling: r.data.ruling as Ruling, have: Math.min(2, Number(r.data.fewestForgers) || 0), parties: (r.data.forgerGroup as Party[] | undefined) ?? [], reason: r.title };
    // A fact is a line in our own books, named by its key. People recognize the contact, the account and the payment.
    if (r.type === "unwind") e.unwind = { root: (r.data.root as { label: string }).label, items: (r.data.items as UnwindItem[]).filter((i) => i.kind !== "fact").map((i) => ({ label: i.label, kind: i.kind })) };
    return e;
  });
}

/** Every call an attack made. It is filed under a small company of its own until the attack ends, so both places are read. */
async function attackCalls(ws: string): Promise<LiveEvent[]> {
  const d = await db();
  const labs = (await d.select({ id: workspaces.id }).from(workspaces).where(sql`starts_with(${workspaces.id}, ${`${ws}_lab_`})`)).map((w) => w.id);
  // All of an attack's calls carry the same clock time, so the order they were stored in decides.
  const rows = await d.select().from(gateEvents).where(and(isNotNull(gateEvents.attack), or(eq(gateEvents.workspaceId, ws), labs.length ? inArray(gateEvents.workspaceId, labs) : undefined)))
    .orderBy(asc(gateEvents.at), sql`ctid`).limit(MOST);
  return rows.map((g) => ({ id: g.id, seq: null, actor: "agent", type: "gate", title: g.message, caseNumber: null, caseTitle: null, gate: { tool: g.tool, decision: g.decision, layer: g.layer, message: g.message, attack: g.attack } }));
}

/** What was written down after `after`. Without it, only where the journal stands now. */
export async function liveSince(ws: string, after: number | null): Promise<LiveReply> {
  const d = await db();
  const gate = await attackCalls(ws);
  if (after === null) {
    const [top] = await d.select({ seq: max(journal.seq) }).from(journal).where(eq(journal.workspaceId, ws));
    return { seq: top?.seq ?? 0, events: [], gate };
  }
  const rows = await d.select().from(journal).where(and(eq(journal.workspaceId, ws), gt(journal.seq, after))).orderBy(asc(journal.seq)).limit(MOST);
  return { seq: rows.at(-1)?.seq ?? after, events: await draw(ws, rows), gate };
}

/** The newest entries, newest first. */
export async function recentEvents(ws: string, most = 12): Promise<LiveEvent[]> {
  const rows = await (await db()).select().from(journal).where(and(eq(journal.workspaceId, ws), notInArray(journal.type, [...QUIET]))).orderBy(desc(journal.seq)).limit(most);
  return draw(ws, rows);
}

/** Everything that happened on one request, to play it again. */
export async function liveCase(ws: string, number: number): Promise<LiveReply> {
  const d = await db();
  const [c] = await d.select({ id: cases.id }).from(cases).where(and(eq(cases.workspaceId, ws), eq(cases.number, number)));
  if (!c) return { seq: 0, events: [], gate: [] };
  const rows = await d.select().from(journal).where(and(eq(journal.workspaceId, ws), eq(journal.caseId, c.id))).orderBy(asc(journal.seq)).limit(MOST);
  return { seq: rows.at(-1)?.seq ?? 0, events: await draw(ws, rows), gate: [] };
}

/** What each AI agent has done in this company, and the request worth replaying: the newest one that got a ruling. */
export async function agentStats(ws: string): Promise<{ agents: AgentStats[]; replay: number | null }> {
  const d = await db(), ids = ["reader", "investigator", "planner", "reporter"];
  const [jobs, latest, calls, [seen]] = await Promise.all([
    d.select({ actor: journal.actor, n: count() }).from(journal).where(and(eq(journal.workspaceId, ws), inArray(journal.actor, ids))).groupBy(journal.actor),
    d.selectDistinctOn([journal.actor], { actor: journal.actor, title: journal.title, at: journal.at }).from(journal).where(and(eq(journal.workspaceId, ws), inArray(journal.actor, ids))).orderBy(journal.actor, desc(journal.seq)),
    d.selectDistinctOn([modelCalls.agent], { agent: modelCalls.agent, model: modelCalls.model, mode: modelCalls.mode }).from(modelCalls).where(eq(modelCalls.workspaceId, ws)).orderBy(modelCalls.agent, desc(modelCalls.at)),
    d.select({ number: cases.number }).from(journal).innerJoin(cases, eq(cases.id, journal.caseId)).where(and(eq(journal.workspaceId, ws), eq(journal.type, "ruling"))).orderBy(desc(journal.seq)).limit(1),
  ]);
  return {
    replay: seen?.number ?? null,
    agents: ids.map((id) => {
      const l = latest.find((x) => x.actor === id), m = calls.find((x) => x.agent === id);
      return { id, jobs: Number(jobs.find((x) => x.actor === id)?.n ?? 0), last: l ? { title: l.title, at: l.at } : null, model: m?.model ?? null, mode: m?.mode ?? null };
    }),
  };
}
