import { and, asc, count, desc, eq, ilike, inArray, isNotNull, ne, or, sql, sum } from "drizzle-orm";
import type { PgColumn } from "drizzle-orm/pg-core";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { traceChain, trustedPhone } from "@/core/chain";
import { partyKey, phoneParty } from "@/core/party";
import { findSignals } from "@/core/signals";
import type { CaseStatus, Contact, Evidence, Fact, JournalEntry, Party, RequestKind, RulingResult, UnwindItem } from "@/core/types";
import { db } from "@/db/client";
import * as t from "@/db/schema";
import type {
  AccountView, BenchView, CardView, CaseRow, CaseView, GateEventView, JournalView, MapView, PaymentRow, PersonView, PolicyView, RecoveryView,
  ShellView, StoryView, VendorRow, VendorView,
} from "./contracts";
import { wid } from "./ids";
import { ownAddress, privateMailbox } from "./gateway/mail";
import { entryHash } from "./journal";
import { phoneText } from "./seed/company";
import { storyView } from "./seed/story";

/* Every read takes the workspace id first and filters on it, so one visitor can never see another's company. */

type R<K extends "accounts" | "cases" | "contacts" | "evidence" | "facts" | "journal" | "orders" | "payments" | "people" | "vendors"> = (typeof t)[K]["$inferSelect"];
const NEEDS_YOU: CaseStatus[] = ["needs_call", "needs_approval", "recovering"];
const FINISHED: CaseStatus[] = ["done", "rejected"];
const GROUPS = { needs: NEEDS_YOU, progress: ["new", "investigating", "ready", "paid"], held: ["held"], done: FINISHED } satisfies Record<string, CaseStatus[]>;
/** Money that has left. "waiting" and "frozen" payments have not. */
const LEFT: PaymentRow["state"][] = ["sent", "arrived", "doubted", "recalled"];
const RECALL_HOURS = 72;

const usd = (cents: number) => (cents / 100).toLocaleString("en-US", { style: "currency", currency: "USD" });
const iso = (v: string) => new Date(v).toISOString();
const isoOr = (v: string | null) => (v ? iso(v) : null);
const day = (v: string) => new Date(v).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "America/New_York" });
const listOf = (xs: string[]) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`);
/** Contact labels start with the person's name: "Dana Whitfield, phone in the contract signed Mar 2025". */
const nameOf = (c: Pick<Contact, "label">) => c.label.split(",")[0];

const toPerson = (p: R<"people">): PersonView => ({ id: p.id, name: p.name, title: p.title, role: p.role, hue: p.hue });
const toContact = (c: R<"contacts">): Contact => ({ id: c.id, ownerId: c.ownerId, channel: c.channel, value: c.value, label: c.label, origin: c.origin, state: c.state, confirmedThroughId: c.confirmedThroughId, validFrom: iso(c.validFrom), validTo: isoOr(c.validTo) });
const toEvidence = (e: R<"evidence">): Evidence => ({ id: e.id, factKey: e.factKey, kind: e.kind, label: e.label, result: e.result, forgers: e.forgers, contactId: e.contactId, recordedCall: e.recordedCall, actorId: e.actorId, at: iso(e.at), detail: e.detail });
const toFact = (f: R<"facts">): Fact => ({ id: f.id, key: f.key, value: f.value, state: f.state, evidenceIds: f.evidenceIds, dependsOn: f.dependsOn, validFrom: iso(f.validFrom), validTo: isoOr(f.validTo), caseId: f.caseId });
const toEntry = (j: R<"journal">): JournalEntry => ({ seq: j.seq, id: j.id, caseId: j.caseId, actor: j.actor, type: j.type, title: j.title, data: j.data, at: iso(j.at), prevHash: j.prevHash, hash: j.hash });
const toAccount = (a: R<"accounts">, paid: Map<string, number>): AccountView => ({ id: a.id, bankName: a.bankName, last4: a.last4, state: a.state, since: iso(a.validFrom), timesPaid: paid.get(a.id) ?? 0 });
const accountText = (a: Pick<AccountView, "bankName" | "last4">) => `${a.bankName}, ending ${a.last4}`;

/* ---------- requests ---------- */

function nextStep(c: Pick<R<"cases">, "status" | "kind">, call: Contact | null): string {
  switch (c.status) {
    case "new": return "Reading the request.";
    case "investigating": return c.kind === "bill" ? "Waiting for the site to confirm the work." : "Checking what we know.";
    case "needs_call": return call ? `Call ${nameOf(call)} at ${phoneText(call.value)}.` : "Find a phone number from a source outside this request.";
    case "needs_approval": return "Look at the card, then approve or reject.";
    case "ready": return "Ready to go out.";
    case "paid": return "Ask if the money arrived.";
    case "held": return "On hold until a person sorts out the difference.";
    case "recovering": return "Call the bank with the recall packet.";
    case "rejected": return "Rejected. No money moved.";
    case "done": return "Nothing left to do.";
  }
}

type Where = Parameters<typeof and>[number];
async function caseRows(ws: string, where?: Where, limit = 500): Promise<CaseRow[]> {
  const d = await db();
  const rows = await d.select({ c: t.cases, vendor: t.vendors.name, who: t.people }).from(t.cases)
    .leftJoin(t.vendors, and(eq(t.vendors.id, t.cases.vendorId), eq(t.vendors.workspaceId, ws)))
    .leftJoin(t.people, and(eq(t.people.id, t.cases.assigneeId), eq(t.people.workspaceId, ws)))
    .where(and(eq(t.cases.workspaceId, ws), where)).orderBy(desc(t.cases.updatedAt), desc(t.cases.number)).limit(limit);
  const calling = [...new Set(rows.filter((r) => r.c.status === "needs_call").map((r) => ownerOf(r.c)))].filter((x): x is string => !!x);
  const staffIds = [...new Set(rows.flatMap((r) => (r.vendor ? [] : r.c.employeeId ?? [])))];
  const phones = calling.length ? (await d.select().from(t.contacts).where(and(eq(t.contacts.workspaceId, ws), inArray(t.contacts.ownerId, calling)))).map(toContact) : [];
  const staff = new Map(staffIds.length ? (await d.select({ id: t.people.id, name: t.people.name }).from(t.people).where(and(eq(t.people.workspaceId, ws), inArray(t.people.id, staffIds)))).map((p) => [p.id, p.name]) : []);
  return rows.map(({ c, vendor, who }) => ({
    id: c.id, number: c.number, kind: c.kind, title: c.title, vendorName: vendor ?? staff.get(c.employeeId ?? "") ?? "Unknown sender", status: c.status,
    // With the rule off nothing was checked, so a list must not call it proven.
    ruling: c.rulingDetail?.reason.startsWith("Not checked") ? "not_proven" : c.ruling,
    amountCents: c.amountCents, signalCount: c.signals.length, assignee: who ? toPerson(who) : null, openedAt: iso(c.openedAt), updatedAt: iso(c.updatedAt),
    nextStep: nextStep(c, c.status === "needs_call" && ownerOf(c) ? trustedPhone(ownerOf(c)!, phones) : null),
  }));
}
const ownerOf = (c: Pick<R<"cases">, "vendorId" | "employeeId">) => c.vendorId ?? c.employeeId;

export interface CaseFilter { show?: "all" | "open" | keyof typeof GROUPS; kind?: RequestKind; vendorId?: string }
/** Newest change first. */
export async function listCases(ws: string, filter: CaseFilter = {}): Promise<CaseRow[]> {
  const show = filter.show ?? "all";
  const statuses = show === "all" ? null : show === "open" ? [...GROUPS.needs, ...GROUPS.progress, ...GROUPS.held] : GROUPS[show];
  return caseRows(ws, and(
    statuses ? inArray(t.cases.status, statuses as CaseStatus[]) : undefined,
    filter.kind ? eq(t.cases.kind, filter.kind) : undefined, filter.vendorId ? eq(t.cases.vendorId, filter.vendorId) : undefined,
  ));
}

const KIND_LABEL: Record<string, string> = { mailbox: "Mailbox", phone: "Phone", portal: "Vendor portal", employee: "Our employee" };
const NO_RULING: RulingResult = { ruling: "not_proven", reason: "Nothing we trust confirms this yet.", code: "no_trusted_evidence", fewestForgers: 0, forgerGroup: [], counted: [], ignored: [] };

/** `actingId` decides whether the approve button is offered: whoever made the call may not approve. */
export async function getCaseView(ws: string, caseId: string, actingId: string | null = null): Promise<CaseView | null> {
  const d = await db();
  const [c] = await d.select().from(t.cases).where(and(eq(t.cases.workspaceId, ws), eq(t.cases.id, caseId))).limit(1);
  if (!c) return null;
  const owner = ownerOf(c);
  const [rows, message, evidenceRows, people, contactRows, accounts, orders, tickets, payments, timeline, gate, [space], [vendor]] = await Promise.all([
    caseRows(ws, eq(t.cases.id, caseId)),
    c.messageId ? d.select().from(t.messages).where(and(eq(t.messages.workspaceId, ws), eq(t.messages.id, c.messageId))).then((r) => r[0] ?? null) : null,
    d.select().from(t.evidence).where(and(eq(t.evidence.workspaceId, ws), eq(t.evidence.caseId, caseId))).orderBy(asc(t.evidence.at), asc(t.evidence.id)),
    d.select().from(t.people).where(eq(t.people.workspaceId, ws)),
    owner ? d.select().from(t.contacts).where(and(eq(t.contacts.workspaceId, ws), eq(t.contacts.ownerId, owner))).orderBy(asc(t.contacts.validFrom), asc(t.contacts.id)) : [],
    owner ? d.select().from(t.accounts).where(and(eq(t.accounts.workspaceId, ws), eq(t.accounts.ownerId, owner))) : [],
    c.orderId ? d.select().from(t.orders).where(and(eq(t.orders.workspaceId, ws), eq(t.orders.id, c.orderId))) : [],
    d.select().from(t.tickets).where(and(eq(t.tickets.workspaceId, ws), eq(t.tickets.caseId, caseId))).orderBy(desc(t.tickets.createdAt)),
    c.vendorId ? d.select({ p: t.payments, orderId: t.cases.orderId }).from(t.payments).innerJoin(t.cases, eq(t.cases.id, t.payments.caseId))
      .where(and(eq(t.payments.workspaceId, ws), eq(t.payments.vendorId, c.vendorId))) : [],
    d.select().from(t.journal).where(and(eq(t.journal.workspaceId, ws), eq(t.journal.caseId, caseId))).orderBy(asc(t.journal.seq)),
    gateEvents(ws, eq(t.gateEvents.caseId, caseId)),
    d.select().from(t.workspaces).where(eq(t.workspaces.id, ws)),
    c.vendorId ? d.select().from(t.vendors).where(and(eq(t.vendors.workspaceId, ws), eq(t.vendors.id, c.vendorId))) : [],
  ]);
  const contacts = contactRows.map(toContact), evidence = evidenceRows.map(toEvidence), row = rows[0];
  const paidTimes = new Map<string, number>();
  for (const { p } of payments) if (LEFT.includes(p.state)) paidTimes.set(p.accountId, (paidTimes.get(p.accountId) ?? 0) + 1);

  const claim = { factKey: c.factKey, kind: c.kind, forgers: c.claimForgers, requesterId: c.kind === "payroll_change" ? c.employeeId : null };
  const ruling = c.rulingDetail ?? NO_RULING;
  const callContact = owner ? trustedPhone(owner, contacts) : null;
  const phoneInMessage = message ? (message.read?.newPhone ?? message.body.match(/\(?\d{3}\)?[ .-]?\d{3}[ .-]\d{4}/)?.[0] ?? null) : null;
  const samePhone = (a: string, b: string) => phoneParty(a) === phoneParty(b);
  const offered = contacts.find((x) => x.id === c.contactId)
    ?? contacts.find((x) => x.channel === "phone" && phoneInMessage && samePhone(x.value, phoneInMessage))
    ?? contacts.find((x) => x.channel === "email" && x.value.toLowerCase() === message?.fromAddr.toLowerCase()) ?? callContact;

  const nameParty = (p: Party): string => {
    const kind = p.slice(0, p.indexOf(":")), value = p.slice(p.indexOf(":") + 1);
    if (kind === "phone") return `Whoever answers ${phoneText(phoneParty(value).slice(6))}`;
    if (kind === "employee") { const e = people.find((x) => x.id === value); return e ? `${e.name}, ${e.title}` : "One of our employees"; }
    if (kind === "portal") return `${vendor?.name ?? "The vendor"}'s portal login`;
    const known = contacts.find((x) => x.channel === "email" && partyKey(`mailbox:${x.value}`) === partyKey(p)) ?? null;
    const named = known && nameOf(known) !== "New contact" ? nameOf(known) : null;
    const holder = known ? named : people.find((x) => x.email === value)?.name ?? (message && partyKey(`mailbox:${message.fromAddr}`) === partyKey(p) ? message.fromName : null);
    return holder ? `${holder}'s mailbox` : `The mailbox ${value}`;
  };
  const seen = new Map<string, Party>();
  for (const p of [...claim.forgers, ...evidence.flatMap((e) => e.forgers), ...ruling.forgerGroup, ...(phoneInMessage ? [phoneParty(phoneInMessage)] : []), ...(callContact ? [phoneParty(callContact.value)] : [])])
    if (!seen.has(partyKey(p))) seen.set(partyKey(p), p);

  const own = payments.find((x) => x.p.caseId === caseId)?.p;
  // The call that put this account on file may sit in the bank change case, not in this bill.
  const origin = c.kind === "bill" ? accounts.find((a) => a.id === (tickets[0]?.accountId ?? c.accountId))?.caseId : null;
  const [originCalls, [originCase]] = origin ? await Promise.all([
    d.select({ actorId: t.evidence.actorId }).from(t.evidence).where(and(eq(t.evidence.workspaceId, ws), eq(t.evidence.caseId, origin), eq(t.evidence.kind, "phone_call"))),
    d.select({ ruling: t.cases.ruling }).from(t.cases).where(and(eq(t.cases.workspaceId, ws), eq(t.cases.id, origin))),
  ]) : [[], []];
  const paidIn = timeline.find((j) => j.type === "duplicate")?.data.paidInCaseId;
  const [siblings, [first]] = await Promise.all([
    c.messageId ? d.select({ id: t.cases.id, number: t.cases.number, kind: t.cases.kind, title: t.cases.title, status: t.cases.status }).from(t.cases)
      .where(and(eq(t.cases.workspaceId, ws), eq(t.cases.messageId, c.messageId), ne(t.cases.id, caseId))).orderBy(asc(t.cases.number)) : [],
    typeof paidIn === "string" ? d.select({ number: t.cases.number }).from(t.cases).where(and(eq(t.cases.workspaceId, ws), eq(t.cases.id, paidIn))) : [],
  ]);
  const related = siblings.map(({ id, ...s }) => {
    const p = payments.find((x) => x.p.caseId === id && LEFT.includes(x.p.state))?.p;
    return { ...s, paid: p ? { amountCents: p.amountCents, last4: accounts.find((a) => a.id === p.accountId)?.last4 ?? "" } : null };
  });
  const callers = [...evidence.filter((e) => e.kind === "phone_call"), ...originCalls].flatMap((e) => e.actorId ?? []);
  return {
    row, summary: c.summary, plan: c.plan,
    message: message && { id: message.id, channel: message.channel, fromName: message.fromName, fromAddr: message.fromAddr, subject: message.subject, body: message.body, receivedAt: iso(message.receivedAt), attachments: message.attachments, read: message.read },
    claim, evidence, contacts, ruling, chain: offered ? traceChain(offered.id, contacts) : null, signals: c.signals,
    related, duplicateOf: first?.number ?? null,
    card: first ? null : buildCard({ c, ruling, evidence, contacts, accounts, paidTimes, order: orders[0] ?? null, ticket: tickets[0] ?? null, payments, vendorStatus: vendor?.status ?? null, body: message?.body ?? null, read: message?.read ?? null, ownerName: row.vendorName, settings: space.settings, acting: people.find((p) => p.id === actingId) ?? null, callers, accountUnproven: !!originCase && originCase.ruling !== "proven", nameParty }),
    callContact, phoneInMessage, parties: [...seen.values()].map((party) => ({ party, name: nameParty(party), kindLabel: KIND_LABEL[party.split(":")[0]] })),
    timeline: timeline.map(toEntry), gate,
    payment: own ? paymentRow(own, c.number, row.vendorName, accounts.find((a) => a.id === own.accountId)?.last4 ?? "") : null,
  };
}

/* ---------- the approval card: a rehearsal on a copy of the books ---------- */

interface CardInput {
  c: R<"cases">; ruling: RulingResult; evidence: Evidence[]; contacts: Contact[]; accounts: R<"accounts">[]; paidTimes: Map<string, number>; order: R<"orders"> | null;
  ticket: typeof t.tickets.$inferSelect | null; payments: { p: R<"payments">; orderId: string | null }[]; vendorStatus: string | null; body: string | null;
  read: CaseView["message"] extends infer M | null ? (M extends { read: infer Q } ? Q : never) : never; ownerName: string;
  settings: { evidenceRule: boolean; frozen: boolean }; acting: R<"people"> | null; callers: string[]; accountUnproven: boolean; nameParty: (p: Party) => string;
}
interface Books { account: R<"accounts"> | null; paidToAccount: number; timesPaid: number; leftOnOrder: number | null; trusted: string[]; vendorStatus: string | null }

function buildCard(i: CardInput): CardView {
  const { c, ruling, evidence, contacts, ticket } = i;
  const onFile = i.accounts.find((a) => a.state === "on_file") ?? null;
  const target = c.kind === "contact_change" ? null : i.accounts.find((a) => a.id === (ticket?.accountId ?? c.accountId)) ?? (c.kind === "bill" ? onFile : null);
  const proposedContact = contacts.find((x) => x.id === c.contactId) ?? null;
  const settled = FINISHED.includes(c.status) || c.status === "paid" || c.status === "recovering";
  // Payments are read from the books as they stood before this one, so a finished case still shows its own effect.
  const before = i.payments.filter(({ p }) => p.caseId !== c.id && LEFT.includes(p.state) && (!settled || !c.closedAt || !p.sentAt || p.sentAt <= c.closedAt));
  const books: Books = {
    account: c.kind === "bill" ? target : i.accounts.filter((a) => a.id !== target?.id && (a.state === "on_file" || a.state === "revoked")).sort((a, b) => b.validFrom.localeCompare(a.validFrom))[0] ?? null,
    paidToAccount: before.filter(({ p }) => p.accountId === target?.id).reduce((n, { p }) => n + p.amountCents, 0),
    timesPaid: before.filter(({ p }) => p.accountId === target?.id).length,
    leftOnOrder: i.order ? i.order.amountCents - before.filter((x) => x.orderId === i.order!.id).reduce((n, { p }) => n + p.amountCents, 0) : null,
    trusted: contacts.filter((x) => x.state === "trusted" && !x.validTo && x.id !== c.contactId).map((x) => (x.channel === "phone" ? phoneText(x.value) : x.value)),
    vendorStatus: c.kind === "new_vendor" ? "pending" : i.vendorStatus,
  };
  const after = rehearse(structuredClone(books), c, target, proposedContact);

  const changes: CardView["changes"] = [];
  const show = (label: string, x: string, y: string) => { if (x !== y) changes.push({ label, before: x, after: y }); };
  const accountName = (a: R<"accounts"> | null) => (a ? accountText(a) : "None yet");
  if (c.kind === "bill" && target) {
    show(`Paid to the account ending ${target.last4}`, usd(books.paidToAccount), usd(after.paidToAccount));
    show("Payments to that account", String(books.timesPaid), String(after.timesPaid));
    if (i.order) show(`Left on order ${i.order.number}`, usd(books.leftOnOrder!), usd(after.leftOnOrder!));
  } else {
    show(c.kind === "payroll_change" ? `${i.ownerName}'s pay goes to` : `Bills from ${i.ownerName} are paid to`, accountName(books.account), accountName(after.account));
    show(`Contacts we trust for ${i.ownerName}`, books.trusted.join(", ") || "None yet", after.trusted.join(", ") || "None yet");
    show("Vendor status", label(books.vendorStatus), label(after.vendorStatus));
  }

  const counted = new Set(ruling.counted);
  const missing = evidence.filter((e) => e.result === "nothing" && e.kind !== "payment_history" && !evidence.some((x) => x.kind === e.kind && x.result === "confirmed" && counted.has(x.id))).map((e) => e.label);
  if (ruling.code === "needs_trusted_call" || ruling.code === "chain_broken") missing.push(`Nobody has confirmed this with ${i.ownerName} on a phone number we already trusted`);
  if (ruling.code === "one_party" && !missing.length) missing.push("A second, separate source that agrees");

  if (ruling.code === "trusted_denial") missing.push(...evidence.filter((e) => counted.has(e.id) && e.result === "denied").map((e) => e.label));
  if (i.accountUnproven && target) missing.push(`Nobody proved that the account ending ${target.last4} belongs to ${i.ownerName}`);

  const canPass = ruling.ruling === "proven" || !i.settings.evidenceRule;
  const whyNot = settled ? "This request is finished."
    : i.settings.frozen ? "All payments are frozen until a person lifts the freeze."
    : !canPass ? ruling.reason
    : c.status !== "needs_approval" ? "This request is not waiting for an approval."
    : i.acting && i.acting.role !== "controller" && i.acting.role !== "owner" ? "Only the controller or the owner can approve a payment."
    : i.acting && i.callers.includes(i.acting.id) ? "You made the call for this payment, so someone else has to approve it." : null;

  const forgers = ruling.fewestForgers > 0 ? ruling.forgerGroup.map(i.nameParty) : c.claimForgers.map(i.nameParty);
  const whoCouldFake = ruling.fewestForgers === 0 ? `One party: ${listOf(forgers)}. Nothing else backs it up.`
    : ruling.fewestForgers === 1 ? `One party: ${listOf(forgers)}.` : `${ruling.fewestForgers} separate parties would have to lie together: ${listOf(forgers)}.`;
  const view = target && toAccount(target, i.paidTimes);
  return {
    headline: headline(c, i.ownerName, target), fingerprint: ticket?.fingerprint ?? null, canApprove: whyNot === null, whyNot,
    goesTo: view && { account: view, isNew: target.state !== "on_file" || books.timesPaid === 0, onFile: onFile && toAccount(onFile, i.paidTimes) },
    proven: evidence.filter((e) => counted.has(e.id) && e.result === "confirmed").map((e) => ({ text: e.label, by: e.forgers.map(i.nameParty).join(" or ") })),
    missing, senderClaims: senderQuote(i.body, i.read), whoCouldFake, changes,
  };
}
const label = (s: string | null) => (s ? s[0].toUpperCase() + s.slice(1) : "None");

/** Applies the request to the copy it is given. Only our own records go in; the sender's words never do. */
function rehearse(copy: Books, c: R<"cases">, target: R<"accounts"> | null, contact: Contact | null): Books {
  if (c.kind === "bill") {
    copy.paidToAccount += c.amountCents;
    copy.timesPaid += 1;
    if (copy.leftOnOrder !== null) copy.leftOnOrder -= c.amountCents;
    return copy;
  }
  if (c.kind === "contact_change") { if (contact) copy.trusted.push(contact.channel === "phone" ? phoneText(contact.value) : contact.value); }
  else copy.account = target;
  if (c.kind === "new_vendor") copy.vendorStatus = "active";
  return copy;
}

function headline(c: R<"cases">, owner: string, target: R<"accounts"> | null): string {
  const last4 = target ? ` ending ${target.last4}` : "";
  switch (c.kind) {
    case "bill": return `Pay ${c.amountCents ? usd(c.amountCents) : "a bill with no amount"} to ${owner}, account${last4}`;
    case "bank_change": return `Pay ${owner} at a new account${last4}`;
    case "payroll_change": return `Send ${owner}'s pay to a new account${last4}`;
    case "new_vendor": return `Add ${owner} as a vendor, account${last4}`;
    // The title names every new detail, so a second address cannot ride along unseen.
    case "contact_change": return c.title;
  }
}

/** The sentence around the value the Reader quoted. Shown as a quote and used nowhere else. */
function senderQuote(body: string | null, read: { quotes: { field: string; quote: string }[] } | null): string | null {
  if (!body || !read) return null;
  const q = ["accountLast4", "newPhone", "newEmail", "amountCents"].map((f) => read.quotes.find((x) => x.field === f)?.quote).find((x) => x && body.includes(x));
  if (!q) return null;
  const sentence = body.split(/(?<=[.!?])\s+|\n+/).find((s) => s.includes(q)) ?? q;
  return sentence.trim().slice(0, 240);
}

/* ---------- vendors ---------- */

async function vendorRows(ws: string, vendorId?: string): Promise<{ rows: VendorRow[]; contacts: Contact[]; accounts: R<"accounts">[]; paid: Map<string, number> }> {
  const d = await db();
  const mine = (col: PgColumn) => (vendorId ? eq(col, vendorId) : undefined);
  const [vendors, contactRows, accounts, sums, open] = await Promise.all([
    d.select().from(t.vendors).where(and(eq(t.vendors.workspaceId, ws), mine(t.vendors.id))).orderBy(asc(t.vendors.name)),
    d.select().from(t.contacts).where(and(eq(t.contacts.workspaceId, ws), mine(t.contacts.ownerId))).orderBy(asc(t.contacts.validFrom), asc(t.contacts.id)),
    d.select().from(t.accounts).where(and(eq(t.accounts.workspaceId, ws), mine(t.accounts.ownerId))).orderBy(desc(t.accounts.validFrom)),
    d.select({ accountId: t.payments.accountId, vendorId: t.payments.vendorId, n: count(), cents: sum(t.payments.amountCents) }).from(t.payments)
      .where(and(eq(t.payments.workspaceId, ws), inArray(t.payments.state, LEFT), mine(t.payments.vendorId))).groupBy(t.payments.accountId, t.payments.vendorId),
    d.select({ vendorId: t.cases.vendorId, n: count() }).from(t.cases).where(and(eq(t.cases.workspaceId, ws), inArray(t.cases.status, [...GROUPS.needs, ...GROUPS.progress, ...GROUPS.held] as CaseStatus[]), mine(t.cases.vendorId))).groupBy(t.cases.vendorId),
  ]);
  const contacts = contactRows.map(toContact), paid = new Map(sums.map((s) => [s.accountId, Number(s.n)]));
  return {
    contacts, accounts, paid,
    rows: vendors.map((v) => {
      const onFile = accounts.find((a) => a.ownerId === v.id && a.state === "on_file");
      return {
        id: v.id, name: v.name, trade: v.trade, status: v.status, since: iso(v.sinceAt),
        paidCents: sums.filter((s) => s.vendorId === v.id).reduce((n, s) => n + Number(s.cents), 0), openCases: Number(open.find((o) => o.vendorId === v.id)?.n ?? 0),
        chainOk: contacts.filter((x) => x.ownerId === v.id && !x.validTo && x.state !== "revoked").every((x) => traceChain(x.id, contacts).unbroken),
        account: onFile ? toAccount(onFile, paid) : null,
      };
    }),
  };
}
export const listVendors = async (ws: string): Promise<VendorRow[]> => (await vendorRows(ws)).rows;

export async function getVendorView(ws: string, vendorId: string): Promise<VendorView | null> {
  const { rows, contacts, accounts, paid } = await vendorRows(ws, vendorId);
  if (!rows[0]) return null;
  const d = await db();
  const [facts, cases, payments, [space]] = await Promise.all([
    d.select().from(t.facts).where(and(eq(t.facts.workspaceId, ws), sql`starts_with(${t.facts.key}, ${`${vendorId}.`})`)).orderBy(desc(t.facts.validFrom)),
    caseRows(ws, eq(t.cases.vendorId, vendorId)), paymentRows(ws, eq(t.payments.vendorId, vendorId)),
    d.select({ now: t.workspaces.simNow }).from(t.workspaces).where(eq(t.workspaces.id, ws)),
  ]);
  const now = Date.parse(space.now);
  return {
    row: rows[0], contacts, chains: contacts.map((x) => ({ contactId: x.id, chain: traceChain(x.id, contacts) })), accounts: accounts.map((a) => toAccount(a, paid)),
    facts: facts.map((f) => ({ ...toFact(f), validNow: f.state === "active" && Date.parse(f.validFrom) <= now && (!f.validTo || Date.parse(f.validTo) > now) })), cases, payments,
  };
}

/* ---------- payments and recovery ---------- */

const paymentRow = (p: R<"payments">, caseNumber: number, vendorName: string, last4: string): PaymentRow =>
  ({ id: p.id, caseId: p.caseId, caseNumber, vendorName, amountCents: p.amountCents, accountLast4: last4, state: p.state, rail: p.rail, externalId: p.externalId, sentAt: isoOr(p.sentAt), checkDueAt: isoOr(p.checkDueAt) });
const joinedPayments = async (ws: string, where?: Where) =>
  (await db()).select({ p: t.payments, n: t.cases.number, v: t.vendors.name, last4: t.accounts.last4 }).from(t.payments)
    .innerJoin(t.cases, eq(t.cases.id, t.payments.caseId)).innerJoin(t.vendors, eq(t.vendors.id, t.payments.vendorId)).innerJoin(t.accounts, eq(t.accounts.id, t.payments.accountId))
    .where(and(eq(t.payments.workspaceId, ws), where)).orderBy(desc(t.payments.sentAt), desc(t.cases.number)).limit(500);
const paymentRows = async (ws: string, where?: Where): Promise<PaymentRow[]> => (await joinedPayments(ws, where)).map((r) => paymentRow(r.p, r.n, r.v, r.last4));
export const listPayments = (ws: string): Promise<PaymentRow[]> => paymentRows(ws);

/** The bank needs what happened, not every check we ran along the way. */
const FOR_THE_BANK = new Set(["read", "message", "call", "applied", "applied_unproven", "ticket_approved", "payment_sent", "missing", "recovery"]);
/** Null when the payment does not exist or nobody doubts it. */
export async function getRecovery(ws: string, paymentId: string): Promise<RecoveryView | null> {
  const [hit] = await joinedPayments(ws, eq(t.payments.id, paymentId));
  const raw = hit?.p, payment = hit && paymentRow(hit.p, hit.n, hit.v, hit.last4);
  if (!raw || !payment || !["doubted", "recalled", "frozen"].includes(payment.state)) return null;
  const d = await db();
  const [origin] = await d.select({ caseId: t.accounts.caseId }).from(t.accounts).where(and(eq(t.accounts.workspaceId, ws), eq(t.accounts.id, raw.accountId)));
  const [facts, contactRows, accounts, vendors, people, entries, unwound, [space]] = await Promise.all([
    d.select().from(t.facts).where(eq(t.facts.workspaceId, ws)), d.select().from(t.contacts).where(eq(t.contacts.workspaceId, ws)), d.select().from(t.accounts).where(eq(t.accounts.workspaceId, ws)),
    d.select().from(t.vendors).where(eq(t.vendors.workspaceId, ws)), d.select().from(t.people).where(eq(t.people.workspaceId, ws)),
    d.select().from(t.journal).where(and(eq(t.journal.workspaceId, ws), inArray(t.journal.caseId, [payment.caseId, ...(origin?.caseId ? [origin.caseId] : [])]))).orderBy(asc(t.journal.seq)),
    d.select().from(t.journal).where(and(eq(t.journal.workspaceId, ws), eq(t.journal.type, "unwind"))).orderBy(asc(t.journal.seq)),
    d.select().from(t.workspaces).where(eq(t.workspaces.id, ws)),
  ]);
  const account = accounts.find((a) => a.id === raw.accountId)!, vendorName = new Map(vendors.map((v) => [v.id, v.name]));
  // The engine wrote down exactly what it undid, so the screen shows that and works nothing out again.
  type Undone = { paymentId: string; root: { kind: "fact" | "contact" | "account"; id: string; label: string }; items: UnwindItem[] };
  const undone = unwound.map((e) => e.data as unknown as Undone).findLast((x) => x.paymentId === paymentId || x.items.some((i) => i.id === paymentId));
  // Labels are rebuilt from our records in plain words, never shown as raw ids.
  const text = (i: { kind: UnwindItem["kind"]; id: string; label: string; amountCents?: number }): string => {
    const f = i.kind === "fact" ? facts.find((x) => x.id === i.id) : undefined, about = (id: string) => !!f && (f.value === id || f.key.endsWith(`=${id}`));
    const a = accounts.find((x) => x.id === i.id || about(x.id)), k = contactRows.find((x) => x.id === i.id || about(x.id)), owner = vendorName.get(f?.key.split(".")[0] ?? "") ?? "this vendor";
    if (f) return a ? `Our record that ${owner} is paid at the account ending ${a.last4}` : k ? `Our record that ${nameOf(k)} speaks for ${owner}` : `Our record that work by ${owner} is owed`;
    if (a) return `${a.bankName} account ending ${a.last4}`;
    return k ? `${nameOf(k)}, ${k.channel === "phone" ? phoneText(k.value) : k.value}` : i.label;
  };
  const items: UnwindItem[] = undone ? [{ ...undone.root, because: "", depth: 0, action: "no_longer_trusted" as const }, ...undone.items].map((i) => ({ ...i, label: text(i) })) : [];

  const doubt = entries.findLast((e) => e.type === "missing");
  const doubtedAt = iso(doubt?.at ?? space.simNow), sentAt = payment.sentAt ?? doubtedAt;
  const deadlineAt = new Date(Date.parse(sentAt) + RECALL_HOURS * 3_600_000).toISOString();
  const who = (id: string) => people.find((p) => p.id === id)?.name;
  const lines = [
    { label: "Amount", value: usd(payment.amountCents) }, { label: "Sent", value: when(sentAt) }, { label: "Paid by", value: space.name }, { label: "Meant for", value: payment.vendorName },
    { label: "Went to", value: accountText(account) }, { label: "Bank reference", value: payment.externalId ?? "None" }, { label: "Payment id", value: payment.id },
    { label: "Reported missing", value: when(doubtedAt) }, { label: "Best chance of recovery ends", value: when(deadlineAt) },
  ];
  const timeline = entries.filter((e) => FOR_THE_BANK.has(e.type)).map((e) => ({ at: iso(e.at), text: who(e.actor) && !e.title.includes(who(e.actor)!) ? `${e.title} (${who(e.actor)})` : e.title }));
  const title = `Recall request: ${usd(payment.amountCents)} sent ${day(sentAt)}`;
  return {
    payment, doubtedAt, deadlineAt, unwind: items,
    packet: {
      title, lines, timeline,
      text: [title, "", "We believe this payment went to an account controlled by a fraudster. Please try to recall it and freeze the money.", "", ...lines.map((l) => `${l.label}: ${l.value}`), "", "What happened", ...timeline.map((x) => `${when(x.at)}  ${x.text}`), "", "Also report this at ic3.gov. Reports made within 72 hours have the best chance."].join("\n"),
    },
  };
}
const when = (v: string) => `${new Date(v).toLocaleString("en-US", { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit", timeZone: "America/New_York" })} Eastern`;

/* ---------- connections ---------- */

export async function getMap(ws: string): Promise<MapView> {
  const d = await db();
  const [vendors, people, accounts, contactRows, cases, [space]] = await Promise.all([
    d.select().from(t.vendors).where(eq(t.vendors.workspaceId, ws)).orderBy(asc(t.vendors.name)), d.select().from(t.people).where(eq(t.people.workspaceId, ws)),
    d.select().from(t.accounts).where(eq(t.accounts.workspaceId, ws)).orderBy(asc(t.accounts.validFrom)), d.select().from(t.contacts).where(eq(t.contacts.workspaceId, ws)),
    d.select({ id: t.cases.id, kind: t.cases.kind, vendorId: t.cases.vendorId, employeeId: t.cases.employeeId, accountId: t.cases.accountId, amountCents: t.cases.amountCents, openedAt: t.cases.openedAt, senderAddr: t.messages.fromAddr })
      .from(t.cases).leftJoin(t.messages, eq(t.messages.id, t.cases.messageId)).where(eq(t.cases.workspaceId, ws)),
    d.select().from(t.workspaces).where(eq(t.workspaces.id, ws)),
  ]);
  const contacts = contactRows.map(toContact), signals = findSignals({ vendors, employees: people, accounts, contacts, cases, now: space.simNow, approvalLimitCents: space.settings.autoPayUnderCents });
  const nodes: MapView["nodes"] = [], edges: MapView["edges"] = [], nodeOf = new Map<string, string>();
  const add = (n: MapView["nodes"][number]) => { const old = nodes.find((x) => x.id === n.id); if (!old) nodes.push(n); else if (RANK[n.tone] > RANK[old.tone]) old.tone = n.tone; };
  const flagged = new Set(signals.filter((s) => s.rule !== "shared_account").flatMap((s) => s.entityIds));
  for (const v of vendors) add({ id: v.id, kind: "vendor", label: v.name, sub: v.trade, tone: v.status === "frozen" ? "bad" : v.status === "pending" || flagged.has(v.id) ? "watch" : "ok" });
  for (const p of people) add({ id: p.id, kind: "employee", label: p.name, sub: p.title, tone: "ok" });
  const ACCOUNT = { on_file: ["paid at", "ok"], revoked: ["was paid at", "ok"], proposed: ["asked to be paid at", "watch"], rejected: ["refused account", "bad"] } as const;
  // Accounts, phones and mailboxes are keyed by what they are, so two owners of the same one meet at a single node.
  for (const a of accounts) {
    // Every request saves its own row, so one real account can have several. It gets one line that says where it stands now.
    const states = accounts.filter((x) => x.ownerId === a.ownerId && x.fingerprint === a.fingerprint).map((x) => x.state);
    const state = (["on_file", "rejected", "proposed", "revoked"] as const).find((s) => states.includes(s))!, id = `account:${a.fingerprint}`, tone = ACCOUNT[state][1];
    const text = state === "rejected" && states.includes("revoked") ? "refused, once on file" : ACCOUNT[state][0];
    nodeOf.set(a.id, id);
    add({ id, kind: "account", label: `Ending ${a.last4}`, sub: a.bankName, tone });
    if (!edges.some((e) => e.from === a.ownerId && e.to === id)) edges.push({ from: a.ownerId, to: id, label: text, tone, since: iso(a.validFrom) });
  }
  for (const x of contacts) {
    const kind = x.channel === "phone" ? "phone" : "mailbox", id = `${kind}:${x.value.toLowerCase()}`, sound = traceChain(x.id, contacts).unbroken;
    const tone = x.state === "revoked" ? "bad" : sound ? "ok" : "watch";
    nodeOf.set(x.id, id);
    add({ id, kind, label: x.channel === "phone" ? phoneText(x.value) : x.value, sub: nameOf(x), tone });
    edges.push({ from: x.ownerId, to: id, label: sound ? "confirmed contact" : x.state === "revoked" ? "no longer trusted" : "never confirmed", tone, since: x.validFrom });
    // A domain is only worth a node when it is not one we already know for this owner.
    const domain = x.channel === "email" ? x.value.split("@")[1] : null;
    if (domain && !sound) {
      add({ id: `domain:${domain}`, kind: "domain", label: domain, sub: "Not the vendor's usual address", tone: "bad" });
      edges.push({ from: id, to: `domain:${domain}`, label: "written from", tone: "bad", since: x.validFrom });
    }
  }
  return { nodes, edges, signals: signals.map((s) => ({ ...s, entityIds: [...new Set(s.entityIds.map((e) => nodeOf.get(e) ?? e))] })) };
}
const RANK = { ok: 0, watch: 1, bad: 2 };

/* ---------- blocked calls, journal, rules ---------- */

async function gateEvents(ws: string, where?: Where, limit = 200): Promise<GateEventView[]> {
  const rows = await (await db()).select({ g: t.gateEvents, n: t.cases.number, a: t.alerts }).from(t.gateEvents)
    .leftJoin(t.cases, and(eq(t.cases.id, t.gateEvents.caseId), eq(t.cases.workspaceId, ws))).leftJoin(t.alerts, and(eq(t.alerts.gateEventId, t.gateEvents.id), eq(t.alerts.workspaceId, ws)))
    .where(and(eq(t.gateEvents.workspaceId, ws), where)).orderBy(desc(t.gateEvents.at), desc(t.gateEvents.id)).limit(limit);
  return rows.map(({ g, n, a }) => ({
    id: g.id, tool: g.tool, decision: g.decision, layer: g.layer, ruleId: g.ruleId, message: g.message, args: g.args, attack: g.attack, at: iso(g.at), caseId: g.caseId, caseNumber: n,
    alert: a && { id: a.id, state: a.state, toAddr: a.toAddr, subject: a.subject, body: a.body },
  }));
}
/** Newest first. `only` narrows to blocked calls. */
export const listGateEvents = (ws: string, only?: "blocked"): Promise<GateEventView[]> => gateEvents(ws, only ? eq(t.gateEvents.decision, only) : undefined);

/** Checks the whole chain, then returns the newest entries first. */
export async function getJournal(ws: string, limit = 200): Promise<JournalView> {
  const rows = (await (await db()).select().from(t.journal).where(eq(t.journal.workspaceId, ws)).orderBy(asc(t.journal.seq))).map(toEntry);
  let prev = "0".repeat(64), brokenAtSeq: number | null = null;
  for (const e of rows) {
    if (e.prevHash !== prev || entryHash(prev, e) !== e.hash) { brokenAtSeq = e.seq; break; }
    prev = e.hash;
  }
  return { entries: rows.slice(-limit).reverse(), intact: brokenAtSeq === null, brokenAtSeq, total: rows.length };
}

/** Plain names for the rules in the Swytchcode files. A rule without one here still shows, under its own description. */
const POLICY_TITLES: Record<string, string> = {
  "allowed-tools": "Only listed tools", "own-mailbox-only": "One mailbox only", "amount-above-zero": "Amounts must be above zero", "ticket-must-be-ours": "The ticket must be real",
  "one-run-per-ticket": "One payment per ticket", "approval-required": "A person must approve first", "daily-cap": "Daily limit", "vendor-weekly-cap": "Weekly limit per vendor",
  "hourly-count": "Hourly payment count", "dollars-only": "US dollars only", "single-transfer-cap": "Limit on one transfer", "daily-transfer-cap": "Daily bank limit", "hourly-mail-count": "Hourly alert count",
};
/** What our own verifier checks after Swytchcode has let a call through (src/server/gateway/verifier.ts). */
const VERIFIER_RULES: { ids: string[]; title: string; plain: string; rule: unknown }[] = [
  { ids: ["one_party", "needs_trusted_call", "chain_broken", "no_trusted_evidence", "trusted_denial"], title: "Proof from two separate parties", plain: "Money moves only when at least two separate parties would have to lie together. A new destination also needs a recorded call to a number we already trusted.", rule: { fewestForgers: { atLeast: 2 }, changedDestination: { needs: "recorded call to a trusted number, outside the request" }, anyTrustedNo: "stops it" } },
  { ids: ["ticket_mismatch"], title: "The payment must equal the ticket", plain: "Vendor, bank account and amount must be exactly what the ticket says. A $100 ticket cannot pay $5,000.", rule: { equal: ["vendor", "account", "amount"] } },
  { ids: ["unknown_ticket", "ticket_closed"], title: "Tickets are real and work once", plain: "A ticket we did not issue, or one already used, moves nothing.", rule: { ticket: { issuedBy: "our verifier", uses: 1 } } },
  { ids: ["account_not_on_file"], title: "Only the account on file", plain: "A bill is paid to the account we confirmed earlier. An account named in the bill itself opens a separate check.", rule: { account: { state: "on file" } } },
  { ids: ["approval_missing", "wrong_role", "same_person", "card_changed"], title: "Approval by someone who took no part", plain: "Large and first-time payments wait for the controller or the owner. Whoever ordered, received or made the call cannot approve, and the card must not have changed.", rule: { needsApproval: ["first payment to an account", "above the automatic limit"], approver: { role: ["controller", "owner"], tookPart: false } } },
  { ids: ["duplicate_invoice", "already_paid", "payment_closed", "order_used_up"], title: "No bill is paid twice", plain: "The same invoice from the same vendor is paid once, and an order never pays out more than the work confirmed on it.", rule: { invoice: { perVendor: "once" } } },
  { ids: ["vendor_not_approved", "unknown_vendor", "vendor_frozen", "not_a_bill", "unknown_case"], title: "Approved vendors only", plain: "Money goes only to a vendor we have approved, for a bill with an amount, and never while that vendor is frozen.", rule: { vendor: { status: "active" }, request: { kind: "bill", amount: { above: 0 } } } },
  { ids: ["frozen", "alarm_down"], title: "Everything stops when something is wrong", plain: "Ten blocked calls in ten minutes stop all payments until a person looks. If an alert cannot be sent, no new payment starts.", rule: { freezeAfter: { blocked: 10, minutes: 10 }, alertsMustWork: true } },
];

async function policyFile(project: "agent" | "vault"): Promise<{ id: string; description?: string }[]> {
  // Spelled out in full so the build can see which files to ship.
  const file = project === "agent" ? path.join(process.cwd(), "swytchcode/agent/.swytchcode/integrations/policies.json") : path.join(process.cwd(), "swytchcode/vault/.swytchcode/integrations/policies.json");
  try { return (JSON.parse(await readFile(file, "utf8")) as { policies: { id: string; description?: string }[] }).policies; }
  catch (e) { console.error(`[rules] could not read the ${project} policy file`, e); return []; }
}
export async function getPolicies(ws: string): Promise<PolicyView[]> {
  const [agent, vault, blocked] = await Promise.all([
    policyFile("agent"), policyFile("vault"),
    (await db()).select({ ruleId: t.gateEvents.ruleId, n: count() }).from(t.gateEvents).where(and(eq(t.gateEvents.workspaceId, ws), eq(t.gateEvents.decision, "blocked"))).groupBy(t.gateEvents.ruleId),
  ]);
  const times = new Map(blocked.map((b) => [b.ruleId, Number(b.n)]));
  const fromFile = (p: { id: string; description?: string }, project: "agent" | "vault"): PolicyView => {
    // Tests are for developers; the screen shows the rule itself.
    const rule = Object.fromEntries(Object.entries(p).filter(([k]) => k !== "tests" && k !== "description"));
    // Both projects have an "allowed-tools" rule. Blocks recorded for the agent belong to the agent's file.
    const shared = project === "vault" && agent.some((a) => a.id === p.id);
    return { id: shared ? `vault:${p.id}` : p.id, title: `${POLICY_TITLES[p.id] ?? p.id}${project === "vault" ? " (bank side)" : ""}`, plain: p.description ?? "", rule: JSON.stringify(rule, null, 2), layer: "swytchcode", blockedCount: shared ? 0 : times.get(p.id) ?? 0 };
  };
  return [
    ...agent.map((p) => fromFile(p, "agent")), ...VERIFIER_RULES.map((r): PolicyView => ({ id: r.ids[0], title: r.title, plain: r.plain, rule: JSON.stringify(r.rule, null, 2), layer: "verifier", blockedCount: r.ids.reduce((n, x) => n + (times.get(x) ?? 0), 0) })),
    ...vault.map((p) => fromFile(p, "vault")),
  ];
}

/* ---------- shell, story, results, search ---------- */

export async function getShell(ws: string, actingId: string | null = null): Promise<ShellView | null> {
  const d = await db();
  const [[w], people, statuses, [blocked], [watching]] = await Promise.all([
    d.select().from(t.workspaces).where(eq(t.workspaces.id, ws)), d.select().from(t.people).where(eq(t.people.workspaceId, ws)),
    d.select({ s: t.cases.status, n: count() }).from(t.cases).where(eq(t.cases.workspaceId, ws)).groupBy(t.cases.status),
    d.select({ n: count() }).from(t.gateEvents).where(and(eq(t.gateEvents.workspaceId, ws), eq(t.gateEvents.decision, "blocked"))),
    d.select({ n: count() }).from(t.payments).where(and(eq(t.payments.workspaceId, ws), eq(t.payments.state, "sent"), isNotNull(t.payments.checkDueAt))),
  ]);
  if (!w || !people.length) return null;
  const SEATS = ["controller", "payables", "buyer", "site", "payroll", "owner"];
  const views = people.map(toPerson).sort((a, b) => SEATS.indexOf(a.role) - SEATS.indexOf(b.role));
  const total = (test: (s: CaseStatus) => boolean) => statuses.filter((x) => test(x.s)).reduce((n, x) => n + Number(x.n), 0);
  return {
    workspace: { id: w.id, name: w.name, mode: w.mode, simNow: iso(w.simNow), storyStep: w.storyStep, frozen: w.settings.frozen, evidenceRule: w.settings.evidenceRule },
    people: views, actingAs: views.find((p) => p.id === (actingId ?? wid(ws, "per_maya"))) ?? views[0],
    counts: { needsYou: total((s) => NEEDS_YOU.includes(s)), open: total((s) => !FINISHED.includes(s)), blocked: Number(blocked.n), watching: Number(watching.n) },
    gateway: process.env.GATEWAY === "swytchcode" ? "swytchcode" : "local", reader: process.env.LLM_MODE === "live" || process.env.LLM_MODE === "auto" ? process.env.LLM_MODE : "recorded",
    mailbox: privateMailbox() || (w.mode === "live" && process.env.GATEWAY === "swytchcode") ? ownAddress() : null,
  };
}

export const getStory = (ws: string): Promise<StoryView> => storyView(ws);

/** Null until a real benchmark run has written its file. */
export async function getBench(): Promise<BenchView | null> {
  try { return JSON.parse(await readFile(path.join(process.cwd(), "bench/results/latest.json"), "utf8")) as BenchView; }
  catch (e) { if ((e as NodeJS.ErrnoException).code !== "ENOENT") console.error("[results] could not read the last run", e); return null; }
}

export interface SearchHit { kind: "request" | "vendor" | "person"; id: string; label: string; sub: string; caseId?: string }
/** Requests by title, invoice, order or number; vendors by name, trade or account ending; people by name. */
export async function searchAll(ws: string, q: string): Promise<SearchHit[]> {
  const text = q.trim().slice(0, 80);
  if (!text) return [];
  const like = `%${text.replace(/[\\%_]/g, "\\$&")}%`, number = /^#?(\d{1,9})$/.exec(text)?.[1], d = await db();
  const [cases, vendors, people] = await Promise.all([
    d.select({ id: t.cases.id, number: t.cases.number, title: t.cases.title, status: t.cases.status, cents: t.cases.amountCents, vendor: t.vendors.name }).from(t.cases)
      .leftJoin(t.vendors, eq(t.vendors.id, t.cases.vendorId)).leftJoin(t.orders, eq(t.orders.id, t.cases.orderId))
      .where(and(eq(t.cases.workspaceId, ws), or(ilike(t.cases.title, like), ilike(t.cases.invoiceNumber, like), ilike(t.orders.number, like), ilike(t.vendors.name, like), number ? eq(t.cases.number, Number(number)) : undefined)))
      .orderBy(desc(t.cases.updatedAt)).limit(12),
    d.selectDistinct({ id: t.vendors.id, name: t.vendors.name, trade: t.vendors.trade }).from(t.vendors).leftJoin(t.accounts, eq(t.accounts.ownerId, t.vendors.id))
      .where(and(eq(t.vendors.workspaceId, ws), or(ilike(t.vendors.name, like), ilike(t.vendors.trade, like), ilike(t.accounts.last4, like)))).limit(6),
    d.select().from(t.people).where(and(eq(t.people.workspaceId, ws), or(ilike(t.people.name, like), ilike(t.people.title, like)))).limit(6),
  ]);
  return [
    ...cases.map((c): SearchHit => ({ kind: "request", id: c.id, label: c.title, sub: `Request ${c.number}${c.cents ? `, ${usd(c.cents)}` : ""}`, caseId: c.id })),
    ...vendors.map((v): SearchHit => ({ kind: "vendor", id: v.id, label: v.name, sub: v.trade })), ...people.map((p): SearchHit => ({ kind: "person", id: p.id, label: p.name, sub: p.title })),
  ];
}
