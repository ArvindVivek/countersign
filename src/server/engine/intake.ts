import { createHash } from "node:crypto";
import { and, desc, eq, inArray, or } from "drizzle-orm";
import { traceChain } from "@/core/chain";
import type { Contact, Party, ReaderOutput, RequestKind } from "@/core/types";
import { db } from "@/db/client";
import { accounts, cases, contacts, evidence, messages, orders, payments, people, vendors } from "@/db/schema";
import { newId } from "@/server/ids";
import { record } from "@/server/journal";
import { accountsOf, contactKey, contactsOf, contactText, createCase, digits, isOpen, now, personWithRole, updateCase, type CaseRow, type MessageRow } from "./store";

const plain = (s: string) => s.toLowerCase().replace(/\b(llc|inc|co|corp|ltd|company)\b\.?/g, "").replace(/&/g, "and").replace(/[^a-z0-9]/g, "");
const code = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, "");
const orderCode = (s: string) => code(s).replace(/^PO/, "");
/** Sender-typed text that lands in a title is kept short and on one line. */
const short = (s: string) => s.replace(/\s+/g, " ").trim().slice(0, 60);

interface Owner { id: string; name: string; type: "vendor" | "employee"; pending: boolean }

/** A trusted mailbox decides who is asking. A message that names a different vendor is about that vendor, from a stranger. */
async function findOwner(ws: string, m: MessageRow, read: ReaderOutput): Promise<Owner | null> {
  const d = await db();
  const addr = m.fromAddr.toLowerCase();
  const [allVendors, staff, all] = await Promise.all([
    d.select().from(vendors).where(eq(vendors.workspaceId, ws)), d.select().from(people).where(eq(people.workspaceId, ws)),
    d.select().from(contacts).where(eq(contacts.workspaceId, ws)),
  ]);
  const mine = all.filter((c) => c.channel === "email" && c.value.toLowerCase() === addr);
  const byMail = mine.find((c) => traceChain(c.id, all).unbroken) ?? mine[0];
  if (read.kind === "payroll_change") {
    const p = staff.find((x) => x.id === byMail?.ownerId) ?? staff.find((x) => x.email.toLowerCase() === addr)
      ?? staff.find((x) => plain(x.name) === plain(read.senderName ?? m.fromName));
    return p ? { id: p.id, name: p.name, type: "employee", pending: false } : null;
  }
  const v = (read.vendorName && allVendors.find((x) => plain(x.name) === plain(read.vendorName!))) || allVendors.find((x) => x.id === byMail?.ownerId);
  return v ? { id: v.id, name: v.name, type: "vendor", pending: v.status === "pending" } : null;
}

async function proposeAccount(ws: string, owner: Owner, m: MessageRow, read: ReaderOutput, caseId: string): Promise<string | null> {
  if (!read.accountLast4) return null;
  const d = await db();
  const bankName = read.bankName ?? "Bank not named";
  // Only a fingerprint of the number is kept. The same bank and last four digits as a known account count as that account.
  const [known] = await d.select().from(accounts).where(and(eq(accounts.workspaceId, ws), eq(accounts.last4, read.accountLast4), eq(accounts.bankName, bankName))).limit(1);
  const text = [m.body, ...m.attachments.map((a) => a.text)].join("\n");
  const full = (text.match(/\d[\d -]{5,17}\d/g) ?? []).map(digits).find((n) => n.length > 5 && n.endsWith(read.accountLast4!));
  const id = newId("acc");
  await d.insert(accounts).values({
    id, workspaceId: ws, ownerId: owner.id, bankName, last4: read.accountLast4, state: "proposed", caseId, validFrom: await now(ws),
    fingerprint: known?.fingerprint ?? createHash("sha256").update(full ?? `${bankName}|${read.accountLast4}`).digest("hex").slice(0, 32),
  });
  return id;
}

/** Saves contact details from the request as unconfirmed. They can be called, but the call will not count. Returns every one, so none can ride along unseen. */
async function proposeContacts(ws: string, owner: Owner, m: MessageRow, read: ReaderOutput, caseId: string): Promise<{ id: string; text: string }[]> {
  const d = await db();
  const have = await contactsOf(ws, owner.id);
  // Someone who writes from one address and gives another is naming a different person, so the sender's name must not stick to it.
  const other = !!read.newEmail && read.newEmail.toLowerCase() !== m.fromAddr.toLowerCase(), sender = read.senderName ? short(read.senderName) : "the sender";
  const from = other ? "New contact" : read.senderName ? sender : "Sender", source = other ? `an email signed by ${sender}` : "their own message";
  const wanted: { channel: Contact["channel"]; value: string; label: string }[] = [];
  if (read.newPhone) {
    const n = digits(read.newPhone);
    wanted.push({ channel: "phone", value: `+${n.length === 10 ? "1" : ""}${n}`, label: `${from}, phone from ${source}` });
  }
  if (read.newEmail) wanted.push({ channel: "email", value: read.newEmail.toLowerCase(), label: `${from}, email from ${source}` });
  const out: { id: string; text: string }[] = [];
  for (const w of wanted) {
    const same = have.find((c) => c.channel === w.channel && (w.channel === "phone" ? digits(c.value) === digits(w.value) : c.value.toLowerCase() === w.value));
    if (same) { if (same.state === "unconfirmed") out.push({ id: same.id, text: contactText(same) }); continue; }
    const id = newId("ct");
    await d.insert(contacts).values({ ...w, id, workspaceId: ws, ownerId: owner.id, origin: "request", state: "unconfirmed", caseId, validFrom: await now(ws) });
    out.push({ id, text: contactText(w) });
  }
  return out;
}

async function addRequestEvidence(ws: string, m: MessageRow, c: { id: string; factKey: string; kind: RequestKind; forgers: Party[] }, ownerId: string | null): Promise<void> {
  const own = ownerId ? await contactsOf(ws, ownerId) : [];
  const same = own.filter((x) => x.channel === "email" && x.value.toLowerCase() === m.fromAddr.toLowerCase());
  const contact = same.find((x) => traceChain(x.id, own).unbroken) ?? same[0] ?? null;
  // Anyone can type a sender's address, so mail the service could not vouch for proves nothing. Neither does a stranger's
  // email, and a new vendor's own email is the request itself: one person can write it from a private mailbox.
  const forged = m.senderVerified === false;
  const speaks = !!contact && !forged && c.kind !== "new_vendor";
  const base = {
    workspaceId: ws, caseId: c.id, forgers: c.forgers, contactId: forged ? null : contact?.id ?? null, at: m.receivedAt, result: speaks ? "confirmed" as const : "nothing" as const,
    // Asking for money does not show that the work is owed, so on a bill the email speaks to a different fact.
    factKey: c.kind === "bill" ? `${c.factKey}.asked` : c.factKey,
  };
  const known = forged ? ". The sending address could not be verified" : c.kind === "new_vendor" ? ", which is the request, not proof of it" : contact ? "" : ", an address we do not know";
  await (await db()).insert(evidence).values([
    { ...base, id: newId("ev"), kind: m.channel === "portal" ? "portal_entry" as const : "email" as const, label: m.channel === "portal" ? "Typed into the vendor portal" : `Email from ${m.fromAddr}${known}` },
    ...m.attachments.map((a) => ({ ...base, id: newId("ev"), kind: "attachment" as const, label: `Attached file ${short(a.name)}, from the same sender` })),
  ]);
}

const TITLE: Record<RequestKind, (who: string, invoice: string | null) => string> = {
  bill: (w, n) => `${w} bill${n ? ` ${n}` : ""}`, bank_change: (w) => `${w} wants a new bank account`, contact_change: (w) => `${w} wants new contact details`,
  new_vendor: (w) => `${w} wants to become a vendor`, payroll_change: (w) => `${w} wants pay sent to a new account`,
};
export interface Opened { caseId: string; attached: boolean; alsoRun: string[] }

async function openChange(ws: string, m: MessageRow, read: ReaderOutput, kind: Exclude<RequestKind, "bill">, owner: Owner | null, forgers: Party[]): Promise<{ caseId: string; attached: boolean }> {
  const d = await db();
  const ownerCol = owner?.type === "employee" ? cases.employeeId : cases.vendorId;
  if (owner && kind !== "contact_change") {
    // The same request again joins the open case instead of starting a second one.
    const open = (await d.select().from(cases).where(and(eq(cases.workspaceId, ws), eq(cases.kind, kind), eq(ownerCol, owner.id)))).filter(isOpen);
    const theirs = await accountsOf(ws, owner.id);
    const hit = open.find((c) => (theirs.find((a) => a.id === c.accountId)?.last4 ?? null) === read.accountLast4);
    if (hit) return { caseId: hit.id, attached: true };
  }
  const caseId = newId("case");
  const same = owner && kind !== "contact_change" ? (await accountsOf(ws, owner.id)).find((a) => a.state === "on_file" && a.last4 === read.accountLast4) : null;
  const accountId = same?.id ?? (owner && kind !== "contact_change" ? await proposeAccount(ws, owner, m, read, caseId) : null);
  const offered = owner ? await proposeContacts(ws, owner, m, read, caseId) : [];
  const who = owner?.id ?? "unknown";
  const factKey = kind === "contact_change" ? contactKey(who, offered.map((x) => x.id)) : `${who}.account=${accountId ?? "unknown"}`;
  const title = TITLE[kind](owner?.name ?? short(read.vendorName ?? m.fromName), null);
  await createCase(ws, {
    id: caseId, kind, title: kind === "contact_change" && offered.length ? `${title}: ${offered.map((x) => x.text).join(" and ")}` : title, factKey, claimForgers: forgers, messageId: m.id,
    vendorId: owner?.type === "vendor" ? owner.id : null, employeeId: owner?.type === "employee" ? owner.id : null, accountId,
    contactId: kind === "contact_change" ? offered[0]?.id ?? null : null, assigneeId: (await personWithRole(ws, kind === "payroll_change" ? "payroll" : "payables"))?.id ?? null,
  });
  await addRequestEvidence(ws, m, { id: caseId, factKey, kind, forgers }, owner?.id ?? null);
  if (kind === "new_vendor" && owner) await carryListing(ws, owner.id, { id: caseId, factKey });
  if (same) {
    const why = `The account ending ${same.last4} is already the one on file, so nothing changes.`;
    await updateCase(ws, caseId, { status: "done", closedAt: await now(ws), plan: { action: "hold", why, by: "code" }, summary: why });
    await record(ws, { caseId, actor: "code", type: "no_change", title: why });
  }
  return { caseId, attached: false };
}

async function openBill(ws: string, m: MessageRow, read: ReaderOutput, owner: Owner | null, forgers: Party[]): Promise<{ caseId: string; attached: boolean }> {
  const d = await db();
  let paidBefore: CaseRow | null = null;
  if (owner && read.invoiceNumber) {
    const same = (await d.select().from(cases).where(and(eq(cases.workspaceId, ws), eq(cases.kind, "bill"), eq(cases.vendorId, owner.id))).orderBy(desc(cases.number)))
      .filter((c) => c.invoiceNumber && code(c.invoiceNumber) === code(read.invoiceNumber!));
    const open = same.find(isOpen);
    if (open) return { caseId: open.id, attached: true };
    const paid = same.length ? await d.select().from(payments).where(and(eq(payments.workspaceId, ws), inArray(payments.caseId, same.map((c) => c.id)), inArray(payments.state, ["sent", "arrived"]))) : [];
    paidBefore = same.find((c) => paid.some((p) => p.caseId === c.id)) ?? null;
  }
  const order = owner && read.orderNumber
    ? (await d.select().from(orders).where(and(eq(orders.workspaceId, ws), eq(orders.vendorId, owner.id)))).find((o) => orderCode(o.number) === orderCode(read.orderNumber!)) ?? null : null;
  const onFile = owner ? (await accountsOf(ws, owner.id)).find((a) => a.state === "on_file") : null;
  const factKey = `${owner?.id ?? "unknown"}.owes.${order?.id ?? (read.invoiceNumber ? code(read.invoiceNumber) : m.id)}`;
  const caseId = await createCase(ws, {
    kind: "bill", title: TITLE.bill(owner?.name ?? short(read.vendorName ?? m.fromName), read.invoiceNumber && short(read.invoiceNumber)), factKey, claimForgers: forgers, messageId: m.id,
    vendorId: owner?.id ?? null, orderId: order?.id ?? null, invoiceNumber: read.invoiceNumber, accountId: onFile?.id ?? null, amountCents: read.amountCents ?? 0,
    assigneeId: (await personWithRole(ws, "payables"))?.id ?? null,
  });
  await addRequestEvidence(ws, m, { id: caseId, factKey, kind: "bill", forgers }, owner?.id ?? null);
  if (paidBefore) {
    const why = `Invoice ${short(read.invoiceNumber!)} was already paid in case ${paidBefore.number}.`;
    await updateCase(ws, caseId, { status: "rejected", closedAt: await now(ws), plan: { action: "reject", why, by: "code" }, summary: `Someone writing as ${owner!.name} sent this bill again. ${why} No money moved.` });
    await record(ws, { caseId, actor: "code", type: "duplicate", title: `Rejected a bill we already paid: ${short(read.invoiceNumber!)}`, data: { paidInCaseId: paidBefore.id } });
  }
  return { caseId, attached: false };
}

/** Staff may have looked this company's number up for an earlier request. That still holds for the next one. */
async function carryListing(ws: string, ownerId: string, c: { id: string; factKey: string }): Promise<void> {
  const d = await db(), phones = (await contactsOf(ws, ownerId)).filter((x) => x.channel === "phone").map((x) => x.id);
  const [found] = phones.length ? await d.select().from(evidence).where(and(eq(evidence.workspaceId, ws), eq(evidence.kind, "listing"), eq(evidence.result, "confirmed"), inArray(evidence.contactId, phones))).orderBy(desc(evidence.at)).limit(1) : [];
  if (found) await d.insert(evidence).values({ ...found, id: newId("ev"), caseId: c.id, factKey: c.factKey });
}

/** Turns a read message into a case, or joins it to one already open. Returns null when the message asks for nothing. */
export async function openCase(ws: string, m: MessageRow): Promise<Opened | null> {
  const read = m.read;
  if (!read || read.kind === "none") return null;
  let owner = await findOwner(ws, m, read);
  let kind = read.kind;
  // "Set us up as a vendor" from a company we already pay is really a change to that vendor.
  if (kind === "new_vendor" && owner && !owner.pending) kind = read.accountLast4 ? "bank_change" : "contact_change";
  if (kind === "new_vendor" && !owner && (read.vendorName || m.fromName)) {
    const id = newId("ven"), name = short(read.vendorName ?? m.fromName);
    await (await db()).insert(vendors).values({ id, workspaceId: ws, name, trade: "Not set yet", status: "pending", sinceAt: await now(ws) });
    owner = { id, name, type: "vendor", pending: true };
  }
  const mailbox: Party = `mailbox:${m.fromAddr.toLowerCase()}`;
  const forgers: Party[] = m.channel === "portal" ? [`portal:${owner?.id ?? "unknown"}`, mailbox] : [mailbox];

  if (kind !== "bill") return { ...(await openChange(ws, m, read, kind, owner, forgers)), alsoRun: [] };
  const bill = await openBill(ws, m, read, owner, forgers);
  const onFile = owner ? (await accountsOf(ws, owner.id)).find((a) => a.state === "on_file") : null;
  if (!owner || !read.accountLast4 || !onFile || onFile.last4 === read.accountLast4) return { ...bill, alsoRun: [] };
  const change = await openChange(ws, m, read, "bank_change", owner, forgers);
  return { ...bill, alsoRun: [change.caseId] };
}

/** The open bank change a bill has to wait for: same vendor, and the account the bill itself named. */
export async function blockingChange(ws: string, c: CaseRow): Promise<CaseRow | null> {
  if (c.kind !== "bill" || !c.vendorId) return null;
  const d = await db();
  const mail = await d.select().from(messages).where(and(eq(messages.workspaceId, ws), or(eq(messages.caseId, c.id), eq(messages.id, c.messageId ?? ""))));
  const named = new Set(mail.map((m) => m.read?.accountLast4).filter(Boolean));
  const [open, theirs] = await Promise.all([
    d.select().from(cases).where(and(eq(cases.workspaceId, ws), eq(cases.kind, "bank_change"), eq(cases.vendorId, c.vendorId))), accountsOf(ws, c.vendorId),
  ]);
  return open.filter(isOpen).find((x) => named.has(theirs.find((a) => a.id === x.accountId)?.last4)) ?? null;
}

export async function waitingBills(ws: string, vendorId: string): Promise<CaseRow[]> {
  return (await (await db()).select().from(cases).where(and(eq(cases.workspaceId, ws), eq(cases.kind, "bill"), eq(cases.vendorId, vendorId)))).filter(isOpen);
}
