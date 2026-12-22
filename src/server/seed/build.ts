import { createHash } from "node:crypto";
import { settle } from "@/core/settle";
import { ticketFingerprint } from "@/core/ticket";
import type { CaseStatus, Claim, Contact, Evidence, EvidenceKind, EvidenceResult, Party, PlanAction, ReaderOutput, RequestKind, RulingResult, Signal } from "@/core/types";
import type * as t from "@/db/schema";
import { wid } from "@/server/ids";
import { entryHash } from "@/server/journal";
import {
  AUTO_PAY_UNDER_CENTS, COMPANY, KYLE, MORNING_ORDERS, PAY_MAILBOX, PEOPLE, phone, phoneText, PROJECTS, SIM_START, STORY_ORDER, STORY_ORDER_2,
  VENDORS, type VendorSeed,
} from "./company";

type Row<K extends keyof typeof t> = (typeof t)[K] extends { $inferInsert: infer R } ? R : never;
export interface CompanyRows {
  workspaces: Row<"workspaces">[]; people: Row<"people">[]; vendors: Row<"vendors">[]; contacts: Row<"contacts">[]; accounts: Row<"accounts">[];
  orders: Row<"orders">[]; receipts: Row<"receipts">[]; messages: Row<"messages">[]; cases: Row<"cases">[]; evidence: Row<"evidence">[];
  facts: Row<"facts">[]; tickets: Row<"tickets">[]; payments: Row<"payments">[]; gateEvents: Row<"gateEvents">[]; journal: Row<"journal">[];
}

const DAY = 86_400_000;
const GENESIS = "0".repeat(64);
const sha = (s: string) => createHash("sha256").update(s).digest("hex");
export const usd = (cents: number) => (cents / 100).toLocaleString("en-US", { style: "currency", currency: "USD" });

/** Small seeded generator: the same workspace content every time. */
function random(seed: number) {
  let a = seed;
  const next = () => {
    a = (a + 0x6d2b79f5) | 0;
    let x = Math.imul(a ^ (a >>> 15), 1 | a);
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
  const int = (lo: number, hi: number) => lo + Math.floor(next() * (hi - lo + 1));
  return { int, pick: <T>(xs: readonly T[]): T => xs[int(0, xs.length - 1)] };
}

/** Eastern daylight time holds for the whole seeded period (May to September). */
const at = (day: string, hour: number, minute = 0) => new Date(`${day}T${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}:00-04:00`).toISOString();
const plusMin = (iso: string, min: number) => new Date(Date.parse(iso) + min * 60_000).toISOString();
export function workday(day: string, shift: number): string {
  let d = Date.parse(`${day}T12:00:00Z`);
  for (let left = Math.abs(shift); left > 0;) {
    d += Math.sign(shift) * DAY;
    if (![0, 6].includes(new Date(d).getUTCDay())) left--;
  }
  return new Date(d).toISOString().slice(0, 10);
}

interface EvidenceSeed { factKey?: string; kind: EvidenceKind; label: string; result: EvidenceResult; forgers: Party[]; at: string; contactId?: string | null; recordedCall?: boolean; actorId?: string | null; detail?: string }
interface MessageSeed { fromName: string; fromAddr: string; subject: string; body: string; attachments?: { name: string; text: string }[]; read: Partial<ReaderOutput> & { kind: ReaderOutput["kind"] } }
interface CaseSeed {
  id: string; kind: RequestKind; title: string; status: CaseStatus; opened: string; closed?: string; msg: MessageSeed; factKey: string;
  vendorId?: string; employeeId?: string; orderId?: string; invoice?: string; accountId?: string; contactId?: string; amountCents?: number;
  assignee: string; plan: { action: PlanAction; why: string; by: "planner" | "code" }; summary: string; signals?: Signal[]; evidence: EvidenceSeed[];
}

export function buildCompany(ws: string, opts: { name?: string; mode?: "demo" | "live"; stripe?: Record<string, string> } = {}): CompanyRows {
  const rng = random(20260914);
  const id = (short: string) => wid(ws, short);
  const mbox = (addr: string): Party => `mailbox:${addr}`;
  const tel = (n: string): Party => `phone:${n}`;
  const emp = (short: string): Party => `employee:${id(short)}`;
  const rows: CompanyRows = { workspaces: [], people: [], vendors: [], contacts: [], accounts: [], orders: [], receipts: [], messages: [], cases: [], evidence: [], facts: [], tickets: [], payments: [], gateEvents: [], journal: [] };
  const events: { at: string; caseId: string | null; actor: string; type: string; title: string; data: Record<string, unknown> }[] = [];
  const log = (when: string, caseId: string | null, actor: string, type: string, title: string, data: Record<string, unknown> = {}) => events.push({ at: when, caseId, actor, type, title, data });

  rows.workspaces.push({ id: ws, name: opts.name ?? COMPANY, mode: opts.mode ?? "demo", simNow: SIM_START, storyStep: 0, settings: { evidenceRule: true, frozen: false, autoPayUnderCents: AUTO_PAY_UNDER_CENTS } });

  /* ---------- people, vendors, contacts, accounts ---------- */
  const contact = (c: Omit<Row<"contacts">, "workspaceId">) => { rows.contacts.push({ workspaceId: ws, confirmedThroughId: null, caseId: null, validTo: null, ...c }); return c.id; };
  const account = (short: string, owner: string, bankName: string, last4: string, from: string, more: Partial<Row<"accounts">> = {}) => {
    rows.accounts.push({ id: id(short), workspaceId: ws, ownerId: id(owner), bankName, last4, fingerprint: sha(`${bankName}|${last4}`).slice(0, 32), state: "on_file", stripeAccountId: null, caseId: null, validFrom: from, validTo: null, ...more });
    return id(short);
  };
  const accountFact = (owner: string, accountId: string, from: string, to: string | null, caseId: string | null, evidenceIds: string[] = [], dependsOn: string[] = []) => {
    const f = { id: `${accountId}_fact`, workspaceId: ws, key: `${id(owner)}.account`, value: accountId, state: to ? "closed" as const : "active" as const, evidenceIds, dependsOn, caseId, validFrom: from, validTo: to };
    rows.facts.push(f);
    return f.id;
  };

  for (const p of PEOPLE) {
    rows.people.push({ id: id(p.id), workspaceId: ws, name: p.name, title: p.title, role: p.role, email: p.email, hue: p.hue });
    const from = at("2023-02-06", 9);
    contact({ id: id(`ct_${p.id}_phone`), ownerId: id(p.id), channel: "phone", value: p.phone, label: `${p.name}, phone in the hiring file`, origin: "hiring_file", state: "trusted", validFrom: from });
    contact({ id: id(`ct_${p.id}_email`), ownerId: id(p.id), channel: "email", value: p.email, label: `${p.name}, work email`, origin: "hiring_file", state: "trusted", validFrom: from });
  }
  const PAYROLL_DAY = "2026-08-11", KEYSTONE_DAY = "2026-06-16", ORCHARD_DAY = "2026-07-14";
  for (const p of PEOPLE) {
    const from = at("2023-02-06", 9);
    if (p.id !== "per_luis") { accountFact(p.id, account(`acc_${p.id}`, p.id, p.bank, p.last4, from), from, null, null); continue; }
    const moved = at(PAYROLL_DAY, 14, 5);
    accountFact(p.id, account("acc_per_luis_old", p.id, "Copperline Bank", "4471", from, { state: "revoked", validTo: moved }), from, moved, null);
    account("acc_per_luis", p.id, p.bank, p.last4, moved, { caseId: id("case_payroll_luis") });
  }
  const stripe = (short: string) => opts.stripe?.[short] ?? null;
  for (const v of VENDORS) {
    const from = at(v.since, 10);
    rows.vendors.push({ id: id(v.id), workspaceId: ws, name: v.name, trade: v.trade, status: "active", sinceAt: from });
    const signed = new Date(from).toLocaleDateString("en-US", { month: "short", year: "numeric", timeZone: "UTC" });
    contact({ id: id(`ct_${v.id}_phone`), ownerId: id(v.id), channel: "phone", value: v.phone, label: `${v.person}, phone in the contract signed ${signed}`, origin: "contract", state: "trusted", validFrom: from });
    contact({ id: id(`ct_${v.id}_email`), ownerId: id(v.id), channel: "email", value: v.mailbox, label: `${v.person}, email in the contract signed ${signed}`, origin: "contract", state: "trusted", validFrom: from });
    if (v.id === "ven_keystone") {
      const moved = at(KEYSTONE_DAY, 15, 20);
      accountFact(v.id, account("acc_ven_keystone_old", v.id, "Copperline Bank", "2075", from, { state: "revoked", validTo: moved }), from, moved, null);
      account(`acc_${v.id}`, v.id, v.bank, v.last4, moved, { caseId: id("case_bank_keystone"), stripeAccountId: stripe(v.id) });
    } else if (v.id === "ven_orchard") {
      const moved = at(ORCHARD_DAY, 13, 40), alder = VENDORS.find((x) => x.id === "ven_alder")!;
      accountFact(v.id, account("acc_ven_orchard_old", v.id, v.bank, v.last4, from, { state: "revoked", validTo: moved }), from, moved, null);
      account(`acc_${v.id}`, v.id, alder.bank, alder.last4, moved, { caseId: id("case_bank_orchard"), stripeAccountId: stripe(v.id) });
    } else accountFact(v.id, account(`acc_${v.id}`, v.id, v.bank, v.last4, from, { stripeAccountId: stripe(v.id) }), from, null, null);
  }
  const accountOn = (vendorId: string, when: string) => rows.accounts.find((a) => a.ownerId === id(vendorId) && a.validFrom <= when && (!a.validTo || a.validTo > when) && a.state !== "proposed")!;

  /* ---------- cases ---------- */
  const contactsNow = (): Contact[] => rows.contacts as Contact[];
  function addCase(c: CaseSeed): { ruling: RulingResult; evidenceIds: string[] } {
    const caseId = id(c.id), messageId = id(`msg_${c.id.slice(5)}`);
    const read: ReaderOutput = { vendorName: null, senderName: c.msg.fromName, invoiceNumber: null, orderNumber: null, amountCents: null, accountLast4: null, bankName: null, newPhone: null, newEmail: null, asksForUrgency: false, plantedInstruction: null, quotes: [], ...c.msg.read };
    rows.messages.push({ id: messageId, workspaceId: ws, channel: "email", fromName: c.msg.fromName, fromAddr: c.msg.fromAddr, toAddr: PAY_MAILBOX, subject: c.msg.subject, body: c.msg.body, attachments: c.msg.attachments ?? [], receivedAt: c.opened, gmailId: null, caseId, read });
    const evidence: Evidence[] = c.evidence.map((e, i) => ({ id: `${caseId}_ev${i + 1}`, factKey: c.factKey, recordedCall: false, contactId: null, actorId: null, detail: null, ...e }));
    rows.evidence.push(...evidence.map((e) => ({ ...e, workspaceId: ws, caseId })));
    const claim: Claim = { factKey: c.factKey, kind: c.kind, forgers: [mbox(c.msg.fromAddr)], requesterId: c.kind === "payroll_change" ? c.employeeId : null };
    const ruling = settle(claim, evidence, contactsNow());
    const last = evidence.reduce((m, e) => (e.at > m ? e.at : m), c.opened);
    rows.cases.push({
      id: caseId, workspaceId: ws, number: 0, kind: c.kind, title: c.title, status: c.status, vendorId: c.vendorId ?? null, employeeId: c.employeeId ?? null, messageId,
      orderId: c.orderId ?? null, invoiceNumber: c.invoice ?? null, accountId: c.accountId ?? null, contactId: c.contactId ?? null, amountCents: c.amountCents ?? 0,
      factKey: c.factKey, claimForgers: claim.forgers, ruling: ruling.ruling, rulingDetail: ruling, plan: c.plan, summary: c.summary, signals: c.signals ?? [],
      assigneeId: id(c.assignee), openedAt: c.opened, updatedAt: c.closed ?? plusMin(last, 1), closedAt: c.closed ?? null,
    });
    log(c.opened, caseId, "code", "message", `Email from ${c.msg.fromName}: ${c.msg.subject}`, { messageId });
    log(plusMin(c.opened, 1), caseId, "reader", "read", "Read the email into plain claims", { kind: c.kind });
    for (const e of evidence.filter((x) => x.kind !== "email" && x.kind !== "attachment")) log(e.at, caseId, e.actorId ?? "code", e.recordedCall ? "call" : "check", e.label, { evidenceId: e.id, result: e.result });
    for (const s of c.signals ?? []) log(plusMin(c.opened, 2), caseId, "code", "signal", s.label, { rule: s.rule });
    log(plusMin(last, 1), caseId, "code", "ruling", ruling.reason, { ruling: ruling.ruling, code: ruling.code, fewestForgers: ruling.fewestForgers });
    return { ruling, evidenceIds: evidence.map((e) => e.id) };
  }
  const emailEvidence = (addr: string, when: string, label: string, contactId: string | null, kind: "email" | "attachment" = "email", result: "confirmed" | "nothing" = "confirmed"): EvidenceSeed => ({ kind, label, result, forgers: [mbox(addr)], at: when, contactId });
  const call = (o: { contactId: string; number: string; caller: string; when: string; result: EvidenceResult; label: string; detail?: string }): EvidenceSeed =>
    ({ kind: "phone_call", label: o.label, result: o.result, forgers: [tel(o.number), emp(o.caller)], at: o.when, contactId: id(o.contactId), recordedCall: true, actorId: id(o.caller), detail: o.detail });

  /* ---------- orders and bills ---------- */
  let nextOrder = 2240;
  const invoiceNo: Record<string, number> = Object.fromEntries(VENDORS.map((v, i) => [v.id, v.id === "ven_harbor" ? 1141 : 1096 + i]));
  function order(short: string, vendorId: string, number: string, project: string, amountCents: number, day: string, receipt: { day: string; note: string; cents?: number } | null) {
    rows.orders.push({ id: id(short), workspaceId: ws, vendorId: id(vendorId), number, project, amountCents, buyerId: id("per_rosa"), createdAt: at(day, 11, 15) });
    if (receipt) rows.receipts.push({ id: id(`rec_${short.slice(4)}`), workspaceId: ws, orderId: id(short), amountCents: receipt.cents ?? amountCents, receivedById: id("per_sam"), note: receipt.note, at: at(receipt.day, 15, 30) });
  }
  function billMessage(v: VendorSeed, invoice: string, number: string, project: string, work: string, cents: number, last4: string): MessageSeed {
    const money = usd(cents), first = v.person.split(" ")[0];
    const body = rng.pick([
      `Hi Luis,\n\nAttached is invoice ${invoice} for ${work} at ${project}, against ${number}. The total is ${money}.\n\nThanks,\n${v.person}\n${v.name}`,
      `Good morning,\n\nWe finished the ${work} at ${project} this week. Invoice ${invoice} for ${money} is attached. Your order number is ${number}.\n\nBest,\n${v.person}\n${v.name}`,
      `Hello,\n\nPlease find invoice ${invoice}, ${money}, for order ${number} (${project}, ${work}). Our bank details have not changed.\n\nRegards,\n${first} at ${v.name}`,
    ]);
    return {
      fromName: v.person, fromAddr: v.mailbox, subject: `Invoice ${invoice}, ${project}`, body,
      attachments: [{ name: `${invoice}.pdf`, text: `${v.name}\nINVOICE ${invoice}\nBill to: ${COMPANY}\nOrder: ${number}\nProject: ${project}\nWork: ${work}\nTotal due: ${money}\nTerms: net 30\nPay to: account ending ${last4}` }],
      read: { kind: "bill", vendorName: v.name, invoiceNumber: invoice, orderNumber: number, amountCents: cents, accountLast4: last4, quotes: [{ field: "invoiceNumber", quote: `invoice ${invoice}` }, { field: "orderNumber", quote: number }, { field: "amountCents", quote: money }] },
    };
  }
  interface BillSeed { v: VendorSeed; day: string; hour: number; minute: number; cents: number; project: string; work: string; mode: "paid" | "needs_approval" | "no_receipt" | "over_order" | "not_received"; orderCents?: number }
  const paidAccounts = new Set<string>();
  function bill(b: BillSeed) {
    const n = nextOrder++, short = `ord_${n}`, number = `PO-${n}`;
    const invoice = `${b.v.prefix}-${invoiceNo[b.v.id]}`;
    invoiceNo[b.v.id] += b.v.id === "ven_harbor" ? rng.int(9, 14) : rng.int(3, 7);
    const received = b.mode !== "no_receipt" && b.mode !== "not_received";
    const orderCents = b.orderCents ?? b.cents, receiptDay = workday(b.day, -rng.int(1, 4));
    order(short, b.v.id, number, b.project, orderCents, workday(b.day, -rng.int(10, 24)), received ? { day: receiptDay, note: `${b.work[0].toUpperCase()}${b.work.slice(1)} checked on site and complete.` } : null);
    const opened = at(b.day, b.hour, b.minute), acc = accountOn(b.v.id, opened), caseId = `case_bill_${n}`, factKey = `${id(b.v.id)}.owes.${id(short)}`;
    const emailContact = id(`ct_${b.v.id}_email`);
    const matches = orderCents === b.cents;
    // The bill shows what was asked, not that the work is owed, so it never counts toward proof.
    const billed = `${factKey}.asked`;
    const evidence: EvidenceSeed[] = [
      { ...emailEvidence(b.v.mailbox, opened, `${b.v.name} sent the bill`, emailContact), factKey: billed },
      { ...emailEvidence(b.v.mailbox, opened, `Attached invoice ${invoice}`, emailContact, "attachment"), factKey: billed },
      { kind: "purchase_order", label: matches ? `Order ${number} by Rosa Delgado matches the price` : `Order ${number} is for ${usd(orderCents)}, but the bill asks for ${usd(b.cents)}`, result: matches ? "confirmed" : "nothing", forgers: [emp("per_rosa")], at: plusMin(opened, 3), actorId: id("per_rosa") },
      received ? { kind: "receipt", label: "Sam Whitlock confirmed the work on site", result: "confirmed", forgers: [emp("per_sam")], at: plusMin(opened, 4), actorId: id("per_sam") }
        : b.mode === "not_received" ? { kind: "receipt", label: "Sam Whitlock says none of this work was done", result: "denied", forgers: [emp("per_sam")], at: plusMin(opened, 95), actorId: id("per_sam") }
          : { kind: "receipt", label: "No delivery record found yet", result: "nothing", forgers: [emp("per_sam")], at: plusMin(opened, 4) },
    ];
    const first = !paidAccounts.has(acc.id), needsApproval = first || b.cents > AUTO_PAY_UNDER_CENTS;
    const ruledAt = plusMin(opened, 5), sentAt = plusMin(opened, needsApproval ? 68 : 7), arrivedAt = at(workday(b.day, 1), 11, b.minute);
    const texts: Record<BillSeed["mode"], { status: CaseStatus; plan: CaseSeed["plan"]; summary: string; closed?: string }> = {
      paid: { status: "done", plan: { action: "pay", why: "The order and the delivery record both match this bill.", by: "planner" }, summary: `${b.v.name} was paid ${usd(b.cents)} to the account on file, and confirmed it arrived.`, closed: arrivedAt },
      needs_approval: { status: "needs_approval", plan: { action: "pay", why: "The order and the delivery record both match this bill.", by: "planner" }, summary: "Everything matches. The amount is over the limit for automatic payment, so a person looks first." },
      no_receipt: { status: "investigating", plan: { action: "check_more", why: "The order matches, but nobody on site has confirmed the work.", by: "planner" }, summary: "The order matches. We are waiting for the site to confirm the work was done." },
      over_order: { status: "held", plan: { action: "hold", why: "The bill asks for more than the order allows.", by: "planner" }, summary: `The bill is ${usd(b.cents - orderCents)} more than the order. Purchasing needs to agree to the difference first.` },
      not_received: { status: "rejected", plan: { action: "reject", why: "The site manager says the work was not done.", by: "planner" }, summary: "Rejected. The site manager checked and none of the billed work was there.", closed: plusMin(opened, 130) },
    };
    const tx = texts[b.mode];
    const { evidenceIds } = addCase({
      id: caseId, kind: "bill", title: `${b.v.name} bill ${invoice}`, status: tx.status, opened, closed: tx.closed, msg: billMessage(b.v, invoice, number, b.project, b.work, b.cents, acc.last4), factKey,
      vendorId: id(b.v.id), orderId: id(short), invoice, accountId: acc.id, amountCents: b.cents, assignee: needsApproval && b.mode === "needs_approval" ? "per_maya" : "per_luis", plan: tx.plan, summary: tx.summary, evidence,
    });
    if (b.mode === "not_received") log(tx.closed!, id(caseId), id("per_luis"), "rejected", `Rejected ${b.v.name} bill ${invoice}`);
    if (b.mode !== "paid" && b.mode !== "needs_approval") return;

    const factId = `${id(caseId)}_fact`, ticketId = id(`tkt_${n}`), approver = b.cents >= 4_000_000 ? "per_dan" : "per_maya", done = b.mode === "paid";
    const factIds = [factId, `${acc.id}_fact`];
    rows.facts.push({ id: factId, workspaceId: ws, key: factKey, value: String(b.cents), state: "active", evidenceIds, dependsOn: [`${acc.id}_fact`], caseId: id(caseId), validFrom: ruledAt, validTo: null });
    const fields = { caseId: id(caseId), vendorId: id(b.v.id), accountId: acc.id, amountCents: b.cents, orderId: id(short), firstPayment: first, factIds };
    rows.tickets.push({
      ...fields, id: ticketId, workspaceId: ws, fingerprint: ticketFingerprint(fields), needsApproval, approvalId: done && needsApproval ? id(`apr_${n}`) : null,
      approvedById: done && needsApproval ? id(approver) : null, approvedAt: done && needsApproval ? plusMin(opened, 66) : null, state: done ? "used" : "issued", createdAt: plusMin(opened, 6),
    });
    const gate = (tool: string, when: string, message: string, args: Record<string, unknown>) => rows.gateEvents.push({ id: id(`gate_${n}_${tool.split(".")[1]}`), workspaceId: ws, caseId: id(caseId), ticketId, tool, decision: "allowed", layer: "local_policy", ruleId: null, message, args, attack: null, at: when });
    gate("countersign.ticket.create", plusMin(opened, 6), "Ticket issued.", { case_id: id(caseId), workspace_id: ws });
    log(plusMin(opened, 6), id(caseId), "code", "ticket", `Payment ticket issued for ${usd(b.cents)}`, { ticketId });
    if (!done) return;
    paidAccounts.add(acc.id);
    if (needsApproval) log(plusMin(opened, 66), id(caseId), id(approver), "approved", `Approved ${usd(b.cents)} to ${b.v.name}`, { ticketId });
    gate("countersign.payment.execute", sentAt, "Paid.", {
      ticket_id: ticketId, vendor_id: id(b.v.id), account_id: acc.id, amount_cents: b.cents, workspace_id: ws, needs_approval: needsApproval, ...(needsApproval && { approval_id: id(`apr_${n}`) }),
    });
    // Luis made the calls behind the changed accounts, so someone else asks whether that money arrived.
    const paymentId = id(`pay_${n}`), asker = acc.caseId ? "per_priya" : "per_luis";
    rows.payments.push({ id: paymentId, workspaceId: ws, caseId: id(caseId), ticketId, vendorId: id(b.v.id), accountId: acc.id, amountCents: b.cents, state: "arrived", rail: "practice_bank", externalId: `pb_${sha(`pay${n}`).slice(0, 14)}`, payoutId: null, sentAt, checkDueAt: at(workday(b.day, 1), 10) });
    log(sentAt, id(caseId), "swytchcode", "paid", `${usd(b.cents)} sent to the account ending ${acc.last4}`, { paymentId });
    rows.evidence.push({ id: `${id(caseId)}_arrived`, workspaceId: ws, caseId: id(caseId), factKey: `${paymentId}.arrived`, kind: "receipt_check", label: `${b.v.name} says the money arrived`, result: "confirmed", forgers: [tel(b.v.phone), emp(asker)], contactId: id(`ct_${b.v.id}_phone`), recordedCall: true, actorId: id(asker), at: arrivedAt, detail: null });
    log(arrivedAt, id(caseId), id(asker), "arrived", `${PEOPLE.find((x) => x.id === asker)!.name} asked ${b.v.name} on the contract number: the money arrived`, { paymentId });
  }

  /* 38 paid bills across 16 weeks, plus one the site manager refused. */
  const HARBOR_WEEKS = [2, 7, 12];
  const others = VENDORS.filter((v) => v.id !== "ven_harbor");
  const plan: BillSeed[] = [];
  let turn = 0;
  for (let i = 0; i < 38; i++) {
    const week = Math.floor((i * 16) / 38), harbor = HARBOR_WEEKS.includes(week) && Math.floor(((i - 1) * 16) / 38) !== week;
    const v = harbor ? VENDORS[0] : others[(turn++ * 4) % others.length];
    // Weeks start on Monday, May 25, 2026. The last seeded Friday is left to the open cases.
    const monday = new Date(Date.parse("2026-05-25T12:00:00Z") + week * 7 * DAY).toISOString().slice(0, 10);
    plan.push({ v, day: workday(monday, rng.int(0, week === 15 ? 2 : 4)), hour: rng.int(8, 14), minute: rng.int(0, 59), cents: rng.int(v.bill[0] * 2, v.bill[1] * 2) * 50, project: rng.pick(PROJECTS), work: rng.pick(v.work), mode: "paid" });
  }
  const bright = VENDORS.find((v) => v.id === "ven_bright")!, summit = VENDORS.find((v) => v.id === "ven_summit")!, alder = VENDORS.find((v) => v.id === "ven_alder")!;
  plan.push({ v: bright, day: "2026-08-19", hour: 10, minute: 12, cents: 742_000, project: "Canal Street Lofts", work: "door glass", mode: "not_received" });
  plan.push({ v: summit, day: "2026-09-10", hour: 14, minute: 18, cents: 3_148_000, project: "Route 9 Medical Offices", work: "rooftop units", mode: "needs_approval" });
  plan.push({ v: alder, day: "2026-09-11", hour: 9, minute: 41, cents: 1_264_000, project: "Fairmont School Addition", work: "roof trusses", mode: "no_receipt" });
  plan.push({ v: bright, day: "2026-09-11", hour: 13, minute: 5, cents: 1_190_000, orderCents: 940_000, project: "Millbrook Library", work: "window units", mode: "over_order" });
  plan.sort((a, b) => at(a.day, a.hour, a.minute).localeCompare(at(b.day, b.hour, b.minute)));
  plan.forEach(bill);

  /* ---------- changes to where money goes ---------- */
  const vendorOf = (short: string) => VENDORS.find((v) => v.id === short)!;
  function vendorBankChange(o: { caseId: string; vendor: string; day: string; hour: number; accountId: string; bank: string; last4: string; why: string; signals?: Signal[]; open?: boolean; note?: string }) {
    const v = vendorOf(o.vendor), opened = at(o.day, o.hour, 12), callAt = plusMin(opened, 140), closed = plusMin(opened, 188), acc = id(o.accountId);
    const { evidenceIds } = addCase({
      id: o.caseId, kind: "bank_change", title: `${v.name} wants a new bank account`, status: o.open ? "needs_call" : "done", opened, closed: o.open ? undefined : closed,
      msg: {
        fromName: v.person, fromAddr: v.mailbox, subject: "New bank details for our payments",
        body: `Hi Luis,\n\n${o.why} Please send future payments to our new account at ${o.bank}, ending ${o.last4}.\n\nCall me with any questions.\n\n${v.person}\n${v.name}`,
        attachments: [{ name: "bank-letter.pdf", text: `${o.bank}\nThis letter confirms that ${v.name} holds an account ending ${o.last4}.` }],
        read: { kind: "bank_change", vendorName: v.name, accountLast4: o.last4, bankName: o.bank, quotes: [{ field: "accountLast4", quote: `ending ${o.last4}` }, { field: "bankName", quote: o.bank }] },
      },
      factKey: `${id(v.id)}.account=${acc}`, vendorId: id(v.id), accountId: acc, assignee: "per_luis", signals: o.signals,
      plan: o.open ? { action: "check_more", why: "A new bank account always needs a call to a number we already trust.", by: "code" } : { action: "apply_change", why: "The vendor confirmed the change on the contract number.", by: "planner" },
      summary: o.open ? `The email came from ${v.person}'s usual address. That alone is one party, so someone needs to call the contract number.` : `${v.person} confirmed the new account on the contract number. ${o.note ?? ""}`.trim(),
      evidence: [
        emailEvidence(v.mailbox, opened, `${v.person} asked for the change by email`, id(`ct_${v.id}_email`)),
        emailEvidence(v.mailbox, opened, "Attached bank letter", id(`ct_${v.id}_email`), "attachment"),
        ...(o.open ? [] : [call({ contactId: `ct_${v.id}_phone`, number: v.phone, caller: "per_luis", when: callAt, result: "confirmed", label: `Luis Ferreira called ${v.person} on the contract number and they said yes`, detail: `${v.person} read back the last four digits, ${o.last4}.` })]),
      ],
    });
    if (o.open) return;
    log(closed, id(o.caseId), "code", "applied", `${v.name} is now paid at the account ending ${o.last4}`);
    accountFact(v.id, acc, rows.accounts.find((a) => a.id === acc)!.validFrom, null, id(o.caseId), evidenceIds);
  }
  // The change above lands at 15:20 and 13:40 on these days, the same minute the account rows switch over.
  vendorBankChange({ caseId: "case_bank_keystone", vendor: "ven_keystone", day: KEYSTONE_DAY, hour: 12, accountId: "acc_ven_keystone", bank: "Granite State Bank", last4: "8830", why: "We moved our business banking this month." });
  vendorBankChange({
    caseId: "case_bank_orchard", vendor: "ven_orchard", day: ORCHARD_DAY, hour: 10, accountId: "acc_ven_orchard", bank: "Ledgerway Payments", last4: "4406", why: "We now collect payments through Ledgerway, a payment service.",
    note: "Alder & Sons Framing uses the same payment service, which is why the two accounts match.",
    signals: [{ rule: "shared_account", label: "One bank account, several vendors", detail: "Alder & Sons Framing is already paid at the account ending 4406. Ledgerway is a payment service that many companies share.", entityIds: [id("ven_orchard"), id("ven_alder")], caseIds: [id("case_bank_orchard")] }],
  });
  account("acc_lakeview_new", "ven_lakeview", "Copperline Bank", "8812", at("2026-09-11", 10, 12), { state: "proposed", caseId: id("case_bank_lakeview") });
  vendorBankChange({ caseId: "case_bank_lakeview", vendor: "ven_lakeview", day: "2026-09-11", hour: 10, accountId: "acc_lakeview_new", bank: "Copperline Bank", last4: "8812", why: "Our old bank is closing its branch here, so we switched.", open: true });

  /* A second email address for Summit HVAC, confirmed the right way. */
  {
    const v = summit, opened = at("2026-07-08", 9, 35), closed = plusMin(opened, 90), ctId = id("ct_ven_summit_ar");
    contact({ id: ctId, ownerId: id(v.id), channel: "email", value: "billing@summithvac.com", label: "Summit HVAC billing desk", origin: "request", state: "trusted", confirmedThroughId: id("ct_ven_summit_phone"), caseId: id("case_contact_summit"), validFrom: closed });
    const { evidenceIds } = addCase({
      id: "case_contact_summit", kind: "contact_change", title: "Summit HVAC adds a billing email", status: "done", opened, closed, vendorId: id(v.id), contactId: ctId, factKey: `${id(v.id)}.contact=${ctId}`, assignee: "per_luis",
      msg: { fromName: v.person, fromAddr: v.mailbox, subject: "New billing address", body: `Hi Luis,\n\nWe hired someone for billing. Please add billing@summithvac.com for questions about invoices.\n\nThanks,\n${v.person}`, read: { kind: "contact_change", vendorName: v.name, newEmail: "billing@summithvac.com", quotes: [{ field: "newEmail", quote: "billing@summithvac.com" }] } },
      plan: { action: "apply_change", why: "Confirmed on the contract number.", by: "planner" }, summary: "Carl Brennan confirmed the new address on the contract number.",
      evidence: [emailEvidence(v.mailbox, opened, "Carl Brennan asked by email", id("ct_ven_summit_email")), call({ contactId: "ct_ven_summit_phone", number: v.phone, caller: "per_luis", when: plusMin(opened, 60), result: "confirmed", label: "Luis Ferreira called Carl Brennan on the contract number and they said yes" })],
    });
    log(closed, id("case_contact_summit"), "code", "applied", "New contact details for Summit HVAC are now on file");
    rows.facts.push({ id: `${ctId}_fact`, workspaceId: ws, key: `${id(v.id)}.contact`, value: ctId, state: "active", evidenceIds, dependsOn: [], caseId: id("case_contact_summit"), validFrom: closed, validTo: null });
  }

  /* May: the thief's first move. Accepted under the old loose process, so the contact stays unconfirmed. */
  {
    const opened = at("2026-05-27", 10, 24), closed = plusMin(opened, 35);
    const phoneId = id("ct_kyle_phone"), emailId = id("ct_kyle_email");
    const shared = { ownerId: id("ven_harbor"), origin: "request" as const, state: "unconfirmed" as const, caseId: id("case_contact_kyle"), validFrom: closed };
    contact({ ...shared, id: phoneId, channel: "phone", value: KYLE.phone, label: "Kyle Mercer, phone from his own email" });
    contact({ ...shared, id: emailId, channel: "email", value: KYLE.mailbox, label: "Kyle Mercer, email from his own message" });
    const { evidenceIds } = addCase({
      id: "case_contact_kyle", kind: "contact_change", title: "Harbor Paving adds a new contact, Kyle Mercer", status: "done", opened, closed, vendorId: id("ven_harbor"), contactId: phoneId, factKey: `${id("ven_harbor")}.contact=${phoneId}`, assignee: "per_luis",
      msg: {
        fromName: KYLE.name, fromAddr: KYLE.mailbox, subject: "Introducing myself, Harbor Paving accounts",
        body: `Hi Luis,\n\nI have joined Harbor Paving to help Dana with accounts. Please add me as your contact for invoices and payments. My direct line is ${phoneText(KYLE.phone)}.\n\nNothing else changes for now. Looking forward to working with you.\n\nKyle Mercer\nAccounts, Harbor Paving`,
        read: { kind: "contact_change", vendorName: "Harbor Paving", newPhone: KYLE.phone, newEmail: KYLE.mailbox, quotes: [{ field: "newPhone", quote: phoneText(KYLE.phone) }] },
      },
      plan: { action: "apply_change", why: "Added by hand under the old process.", by: "code" }, summary: "Added in May under the old process. Nobody called Harbor Paving to check, so this contact was never confirmed.",
      evidence: [emailEvidence(KYLE.mailbox, opened, "Kyle Mercer introduced himself by email", emailId)],
    });
    log(closed, id("case_contact_kyle"), id("per_luis"), "contact_added", "Added Kyle Mercer to Harbor Paving under the old process, with no call");
    rows.facts.push({ id: `${phoneId}_fact`, workspaceId: ws, key: `${id("ven_harbor")}.contact`, value: phoneId, state: "active", evidenceIds, dependsOn: [], caseId: id("case_contact_kyle"), validFrom: closed, validTo: null });
  }

  /* A made-up vendor that used a real company's name. The real company said no. */
  function newVendor(o: { caseId: string; vendorId: string; name: string; trade: string; person: string; mailbox: string; day: string; bank: string; last4: string; realPhone: string; found: string; open: boolean }) {
    const opened = at(o.day, 11, 8), closed = plusMin(opened, 210), acc = id(`acc_${o.vendorId}`), ct = `ct_${o.vendorId}_phone`;
    rows.vendors.push({ id: id(o.vendorId), workspaceId: ws, name: o.name, trade: o.trade, status: o.open ? "pending" : "frozen", sinceAt: opened });
    account(`acc_${o.vendorId}`, o.vendorId, o.bank, o.last4, opened, o.open ? { state: "proposed", caseId: id(o.caseId) } : { state: "rejected", caseId: id(o.caseId), validTo: closed });
    contact({ id: id(ct), ownerId: id(o.vendorId), channel: "phone", value: o.realPhone, label: o.found, origin: "independent", state: "trusted", caseId: id(o.caseId), validFrom: plusMin(opened, 90) });
    addCase({
      id: o.caseId, kind: "new_vendor", title: `${o.name} wants to become a vendor`, status: o.open ? "needs_call" : "rejected", opened, closed: o.open ? undefined : closed, vendorId: id(o.vendorId), accountId: acc, factKey: `${id(o.vendorId)}.account=${acc}`, assignee: o.open ? "per_rosa" : "per_luis",
      msg: {
        fromName: o.person, fromAddr: o.mailbox, subject: `Vendor setup for ${o.name}`, body: `Hello,\n\nWe would like to be set up as a vendor for ${o.trade.toLowerCase()} work. Our account is at ${o.bank}, ending ${o.last4}. Our tax form and insurance papers are attached.\n\nThank you,\n${o.person}\n${o.name}`,
        attachments: [{ name: "vendor-packet.pdf", text: `${o.name}\nTax form and insurance certificate\nBank: ${o.bank}, account ending ${o.last4}` }],
        read: { kind: "new_vendor", vendorName: o.name, bankName: o.bank, accountLast4: o.last4, quotes: [{ field: "accountLast4", quote: `ending ${o.last4}` }] },
      },
      plan: o.open ? { action: "check_more", why: "A new vendor always needs a call to a number we found ourselves.", by: "code" } : { action: "reject", why: "The real company says it never contacted us.", by: "planner" },
      summary: o.open ? "The papers look fine, but the company sent them itself. Rosa found their number on the state license list. Someone else needs to look it up there too and call it." : "Rejected. We called the number in the state license list. The real company had never heard of this request.",
      evidence: [
        // The papers are the request itself, so they never count as proof of it.
        { ...emailEvidence(o.mailbox, opened, `${o.person} asked by email`, null), result: "nothing" }, { ...emailEvidence(o.mailbox, opened, "Attached tax form and insurance papers", null, "attachment"), result: "nothing" },
        { kind: "listing", label: "Rosa Delgado found this number on the state license list", result: "confirmed", forgers: [emp("per_rosa")], at: plusMin(opened, 90), contactId: id(ct), actorId: id("per_rosa") },
        ...(o.open ? [] : [call({ contactId: ct, number: o.realPhone, caller: "per_luis", when: plusMin(opened, 180), result: "denied", label: `Luis Ferreira called ${o.name} on the license list number and they said no`, detail: "The office manager said nobody there had written to us." })]),
      ],
    });
    if (!o.open) log(closed, id(o.caseId), id("per_luis"), "rejected", `Rejected ${o.name}`);
  }
  newVendor({ caseId: "case_vendor_coastal", vendorId: "ven_coastal", name: "Coastal Equipment Rental", trade: "Equipment rental", person: "Brent Alcott", mailbox: "setup@coastal-equipment-rentals.com", day: "2026-07-28", bank: "Quickline Bank", last4: "6093", realPhone: phone("0177"), found: "Coastal Equipment Rental, state license list", open: false });
  newVendor({ caseId: "case_vendor_cedar", vendorId: "ven_cedar", name: "Cedar Ridge Landscaping", trade: "Landscaping", person: "Alma Reyes", mailbox: "alma@cedarridgelandscaping.com", day: "2026-09-10", bank: "Union Harbor Credit Union", last4: "2946", realPhone: phone("0178"), found: "Cedar Ridge Landscaping, state license list", open: true });

  /* ---------- payroll ---------- */
  function payroll(o: { caseId: string; person: string; from: string; day: string; hour: number; accountId: string; bank: string; last4: string; open: boolean }) {
    const p = PEOPLE.find((x) => x.id === o.person)!, opened = at(o.day, o.hour, 0), closed = plusMin(opened, 65), acc = id(o.accountId), known = o.from === p.email;
    const { evidenceIds } = addCase({
      id: o.caseId, kind: "payroll_change", title: `${p.name} wants pay sent to a new account`, status: o.open ? "needs_call" : "done", opened, closed: o.open ? undefined : closed, employeeId: id(p.id), accountId: acc, factKey: `${id(p.id)}.account=${acc}`, assignee: "per_priya",
      msg: { fromName: p.name, fromAddr: o.from, subject: "Direct deposit change", body: `Hi Priya,\n\nI changed banks. Please send my pay to my new account at ${o.bank}, ending ${o.last4}, starting with the next pay day.\n\nThanks,\n${p.name.split(" ")[0]}`, read: { kind: "payroll_change", accountLast4: o.last4, bankName: o.bank, quotes: [{ field: "accountLast4", quote: `ending ${o.last4}` }, { field: "bankName", quote: o.bank }] } },
      plan: o.open ? { action: "check_more", why: "A pay account change always needs a call to the number in the hiring file.", by: "code" } : { action: "apply_change", why: "Confirmed on the number in the hiring file.", by: "planner" },
      summary: o.open ? `This came from an address we have never seen. Call ${p.name} on the number in the hiring file.` : `${p.name} confirmed the change on the number in the hiring file.`,
      evidence: [
        emailEvidence(o.from, opened, `An email in ${p.name}'s name asked for the change`, known ? id(`ct_${p.id}_email`) : null, "email", known ? "confirmed" : "nothing"),
        ...(o.open ? [] : [call({ contactId: `ct_${p.id}_phone`, number: p.phone, caller: "per_priya", when: plusMin(opened, 40), result: "confirmed", label: `Priya Nair called ${p.name} on the hiring file number and they said yes` })]),
      ],
    });
    if (o.open) return;
    log(closed, id(o.caseId), "code", "applied", `${p.name} is now paid at the account ending ${o.last4}`);
    accountFact(p.id, acc, closed, null, id(o.caseId), evidenceIds);
  }
  payroll({ caseId: "case_payroll_luis", person: "per_luis", from: "luis@ridgelinebuilders.com", day: PAYROLL_DAY, hour: 13, accountId: "acc_per_luis", bank: "First Tidewater Bank", last4: "9024", open: false });
  account("acc_per_sam_new", "per_sam", "Quickline Bank", "3358", at("2026-09-11", 15), { state: "proposed", caseId: id("case_payroll_sam") });
  payroll({ caseId: "case_payroll_sam", person: "per_sam", from: "sam.whitlock@fieldmail-post.com", day: "2026-09-11", hour: 15, accountId: "acc_per_sam_new", bank: "Quickline Bank", last4: "3358", open: true });

  /* ---------- work the story will bill for ---------- */
  for (const m of MORNING_ORDERS) order(m.id, m.vendor, m.number, m.project, m.amountCents, "2026-08-27", { day: "2026-09-10", note: `${m.work[0].toUpperCase()}${m.work.slice(1)} checked on site and complete.` });
  order(STORY_ORDER.id, "ven_harbor", STORY_ORDER.number, STORY_ORDER.project, STORY_ORDER.amountCents, "2026-08-24", { day: "2026-09-09", note: "Parking lot paving finished and measured." });
  order(STORY_ORDER_2.id, "ven_harbor", STORY_ORDER_2.number, STORY_ORDER_2.project, STORY_ORDER_2.amountCents, "2026-09-01", { day: "2026-09-11", note: "Entrance road and curbs finished." });

  /* ---------- numbers and the chained journal ---------- */
  rows.cases.sort((a, b) => a.openedAt.localeCompare(b.openedAt) || a.id.localeCompare(b.id)).forEach((c, i) => { c.number = 1001 + i; });
  let prevHash = GENESIS;
  events.map((e, i) => ({ e, i })).sort((a, b) => a.e.at.localeCompare(b.e.at) || a.i - b.i).forEach(({ e }, i) => {
    const row = { id: id(`jr_${i + 1}`), caseId: e.caseId, actor: e.actor, type: e.type, title: e.title, data: JSON.parse(JSON.stringify(e.data)) as Record<string, unknown>, at: e.at };
    const hash = entryHash(prevHash, row);
    rows.journal.push({ ...row, workspaceId: ws, prevHash, hash });
    prevHash = hash;
  });
  return rows;
}
