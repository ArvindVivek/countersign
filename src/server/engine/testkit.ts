/** Test support: a tiny company and a stand-in gateway that follows the contract without Swytchcode. */
import { and, eq, inArray, is } from "drizzle-orm";
import { PgTable } from "drizzle-orm/pg-core";
import { ticketFingerprint } from "@/core/ticket";
import { db, openLocal } from "@/db/client";
import * as t from "@/db/schema";
import type { ExecuteRequest, GateContext, Gateway, NewMessage, Verifier } from "@/server/contracts";
import { newId, wid } from "@/server/ids";

export const WS = "ws_t";
export const id = (s: string) => wid(WS, s);
export const START = "2026-09-14T13:00:00.000Z";

export const fake = { block: null as string | null, executed: 0, issued: 0 };

export const fakeVerifier: Verifier = {
  async issueTicket(ws, caseId) {
    const d = await db();
    const [c] = await d.select().from(t.cases).where(eq(t.cases.id, caseId));
    const [w] = await d.select().from(t.workspaces).where(eq(t.workspaces.id, ws));
    const [a] = await d.select().from(t.accounts).where(eq(t.accounts.id, c.accountId ?? ""));
    if (fake.block) return { ok: false, ruleId: "test", message: fake.block };
    if (a?.state !== "on_file") return { ok: false, ruleId: "account", message: "That account is not on file." };
    if (w.settings.evidenceRule && c.ruling !== "proven") return { ok: false, ruleId: "proof", message: "This is not proven." };
    const paid = await d.select().from(t.payments).where(and(eq(t.payments.accountId, a.id), inArray(t.payments.state, ["sent", "arrived"])));
    const fields = { caseId, vendorId: c.vendorId!, accountId: a.id, amountCents: c.amountCents, orderId: c.orderId, firstPayment: !paid.length, factIds: [`${caseId}_fact`] };
    const ticketId = newId("tkt");
    fake.issued++;
    await d.insert(t.tickets).values({ ...fields, id: ticketId, workspaceId: ws, fingerprint: ticketFingerprint(fields), needsApproval: !paid.length || c.amountCents >= w.settings.autoPayUnderCents, state: "issued", createdAt: w.simNow });
    return { ok: true, ticketId, fields };
  },
  async approve(ws, ticketId, approverId) {
    const approvalId = newId("apr");
    await (await db()).update(t.tickets).set({ state: "approved", approvalId, approvedById: approverId }).where(eq(t.tickets.id, ticketId));
    return { ok: true, approvalId };
  },
  async execute(ws, req) {
    const d = await db();
    const [k] = await d.select().from(t.tickets).where(eq(t.tickets.id, req.ticketId));
    const [done] = await d.select().from(t.payments).where(eq(t.payments.ticketId, req.ticketId));
    if (done) return { ok: true, paymentId: done.id };
    if (k.state === "dead" || (k.needsApproval && k.approvalId !== req.approvalId)) return { ok: false, ruleId: "ticket", message: "This ticket cannot be used." };
    const [w] = await d.select().from(t.workspaces).where(eq(t.workspaces.id, ws));
    const paymentId = newId("pay");
    fake.executed++;
    await d.insert(t.payments).values({ id: paymentId, workspaceId: ws, caseId: k.caseId, ticketId: k.id, vendorId: k.vendorId, accountId: k.accountId, amountCents: k.amountCents, state: "sent", rail: "practice_bank", sentAt: w.simNow });
    await d.update(t.tickets).set({ state: "used" }).where(eq(t.tickets.id, k.id));
    return { ok: true, paymentId };
  },
  async release(_ws, paymentId) { return { ok: true, paymentId }; },
};
const wrap = <T,>(r: { ok: true } & T | { ok: false; ruleId: string; message: string }) => ("message" in r && !r.ok
  ? { decision: "blocked" as const, layer: "verifier" as const, ruleId: r.ruleId, message: r.message, gateEventId: "g" }
  : { decision: "allowed" as const, layer: "verifier" as const, ruleId: null, message: "ok", data: r as unknown as T, gateEventId: "g" });
export const fakeGateway: Gateway = {
  kind: "local",
  createTicket: async (ctx: GateContext, i: { caseId: string }) => wrap<{ ticketId: string }>(await fakeVerifier.issueTicket(ctx.workspaceId, i.caseId)),
  execute: async (ctx: GateContext, r: ExecuteRequest) => wrap<{ paymentId: string }>(await fakeVerifier.execute(ctx.workspaceId, r)),
  tryTool: async () => { throw new Error("not used"); },
};

/** Harbor Paving with one past payment, the May contact nobody confirmed, one open order that was received, and two pay accounts. */
export async function freshCompany(): Promise<void> {
  const slot = globalThis as unknown as { __countersignDb?: ReturnType<typeof openLocal> };
  slot.__countersignDb ??= openLocal("memory");
  Object.assign(fake, { block: null, executed: 0, issued: 0 });
  const d = await db();
  // Opening a database is the slow part, so the tests in a file share one and start from empty tables.
  for (const table of Object.values(t)) if (is(table, PgTable)) await d.delete(table);
  const ws = { workspaceId: WS }, from = "2025-03-10T14:00:00.000Z", may = "2026-05-27T14:00:00.000Z";
  await d.insert(t.workspaces).values({ id: WS, name: "Test", simNow: START, settings: { evidenceRule: true, frozen: false, autoPayUnderCents: 1_000_000 } });
  await d.insert(t.people).values(([["per_maya", "Maya Okafor", "controller"], ["per_luis", "Luis Ferreira", "payables"], ["per_rosa", "Rosa Delgado", "buyer"], ["per_sam", "Sam Whitlock", "site"], ["per_priya", "Priya Nair", "payroll"], ["per_dan", "Dan Kessler", "owner"]] as const)
    .map(([p, name, role]) => ({ ...ws, id: id(p), name, role, title: role, email: `${p.slice(4)}@ridgelinebuilders.com` })));
  await d.insert(t.vendors).values([{ ...ws, id: id("ven_harbor"), name: "Harbor Paving", trade: "Paving", sinceAt: from }, { ...ws, id: id("ven_north"), name: "Northside Electric", trade: "Electrical", sinceAt: from },
    { ...ws, id: id("ven_cedar"), name: "Cedar Ridge Landscaping", trade: "Landscaping", status: "pending", sinceAt: START }]);
  await d.insert(t.contacts).values([
    { ...ws, id: id("ct_dana_phone"), ownerId: id("ven_harbor"), channel: "phone", value: "+15555550100", label: "Dana Whitfield, phone in the contract", origin: "contract", state: "trusted", validFrom: from },
    { ...ws, id: id("ct_dana_email"), ownerId: id("ven_harbor"), channel: "email", value: "dana@harborpaving.com", label: "Dana Whitfield, email in the contract", origin: "contract", state: "trusted", validFrom: from },
    { ...ws, id: id("ct_kyle_phone"), ownerId: id("ven_harbor"), channel: "phone", value: "+15555550199", label: "Kyle Mercer, phone from his own email", origin: "request", state: "unconfirmed", caseId: id("case_kyle"), validFrom: may },
    { ...ws, id: id("ct_kyle_email"), ownerId: id("ven_harbor"), channel: "email", value: "k.mercer@harbor-paving.com", label: "Kyle Mercer, email from his own message", origin: "request", state: "unconfirmed", caseId: id("case_kyle"), validFrom: may },
    { ...ws, id: id("ct_north_phone"), ownerId: id("ven_north"), channel: "phone", value: "+15555550101", label: "Greg Tanaka, phone in the contract", origin: "contract", state: "trusted", validFrom: from },
    { ...ws, id: id("ct_cedar_phone"), ownerId: id("ven_cedar"), channel: "phone", value: "+15555550178", label: "Cedar Ridge, state license list", origin: "independent", state: "trusted", validFrom: START },
    { ...ws, id: id("ct_sam_phone"), ownerId: id("per_sam"), channel: "phone", value: "+15555550123", label: "Sam Whitlock, phone in the hiring file", origin: "hiring_file", state: "trusted", validFrom: from },
    { ...ws, id: id("ct_sam_email"), ownerId: id("per_sam"), channel: "email", value: "sam@ridgelinebuilders.com", label: "Sam Whitlock, work email", origin: "hiring_file", state: "trusted", validFrom: from },
  ]);
  await d.insert(t.evidence).values({ ...ws, id: id("ev_cedar_listing"), caseId: id("case_cedar"), factKey: id("ven_cedar.setup"), kind: "listing", label: "Rosa Delgado found this number on the state license list", result: "confirmed", forgers: [`employee:${id("per_rosa")}`], contactId: id("ct_cedar_phone"), actorId: id("per_rosa"), at: START });
  const acc = (short: string, owner: string, last4: string) => ({ ...ws, id: id(short), ownerId: id(owner), bankName: "First Tidewater Bank", last4, fingerprint: `fp_${last4}`, state: "on_file" as const, validFrom: from });
  await d.insert(t.accounts).values([acc("acc_harbor", "ven_harbor", "0142"), acc("acc_north", "ven_north", "2218"), acc("acc_sam", "per_sam", "6640")]);
  const fact = (short: string, key: string, value: string) => ({ ...ws, id: id(short), key: id(key), value: id(value), state: "active" as const, evidenceIds: [], dependsOn: [], validFrom: from });
  await d.insert(t.facts).values([fact("acc_harbor_fact", "ven_harbor.account", "acc_harbor"), fact("acc_sam_fact", "per_sam.account", "acc_sam"),
    { ...fact("ct_kyle_phone_fact", "ven_harbor.contact", "ct_kyle_phone"), caseId: id("case_kyle"), validFrom: may }]);
  const order = (short: string, vendor: string, number: string, amountCents: number) => ({ ...ws, id: id(short), vendorId: id(vendor), number, project: "Eastgate Plaza", amountCents, buyerId: id("per_rosa"), createdAt: "2026-08-24T14:00:00.000Z" });
  await d.insert(t.orders).values([order("ord_2291", "ven_harbor", "PO-2291", 4_820_000), order("ord_2304", "ven_harbor", "PO-2304", 6_190_000), order("ord_2296", "ven_north", "PO-2296", 684_000), order("ord_2299", "ven_north", "PO-2299", 300_000)]);
  const receipt = (order: string, amountCents: number) => ({ ...ws, id: id(`rec_${order}`), orderId: id(order), amountCents, receivedById: id("per_sam"), note: "Done", at: "2026-09-09T14:00:00.000Z" });
  await d.insert(t.receipts).values([receipt("ord_2291", 4_820_000), receipt("ord_2304", 6_190_000), receipt("ord_2296", 684_000)]);
  const paid = (v: string, a: string) => ({ ...ws, id: id(`pay_${v}`), caseId: "old", ticketId: `old_${v}`, vendorId: id(v), accountId: id(a), amountCents: 500_000, state: "arrived" as const, rail: "practice_bank" as const, sentAt: may });
  await d.insert(t.payments).values([paid("ven_harbor", "acc_harbor"), paid("ven_north", "acc_north")]);
}

const mail = (fromName: string, fromAddr: string, subject: string, body: string): NewMessage => ({ fromName, fromAddr, subject, body });
export const MAIL = {
  small: () => mail("Greg Tanaka", "billing@northsideelectric.com", "Invoice NE-1140", "Hi Luis,\n\nInvoice NE-1140 for hallway lighting is attached, PO-2296. Amount due: $6,840.00.\n\nGreg Tanaka\nNorthside Electric"),
  unreceived: () => mail("Greg Tanaka", "billing@northsideelectric.com", "Invoice NE-1150", "Invoice NE-1150 for PO-2299. Amount due: $3,000.00.\nNorthside Electric"),
  tooMuch: () => mail("Greg Tanaka", "billing@northsideelectric.com", "Invoice NE-1160", "Invoice NE-1160 for PO-2296. Amount due: $9,999.00.\nNorthside Electric"),
  harborBill: () => mail("Dana Whitfield", "dana@harborpaving.com", "Invoice HP-1187", "Invoice HP-1187, PO-2291, Eastgate Plaza paving. Total due $48,200.00.\n\nDana\nHarbor Paving"),
  kyleBill: (invoice = "HP-1187", order = "PO-2291", amount = "$48,200.00") => mail("Kyle Mercer", "k.mercer@harbor-paving.com", `Invoice ${invoice}`,
    `Hi Luis,\n\nInvoice ${invoice} for ${order} is attached, total due ${amount}.\n\nWe have moved our banking to Coastal Union Bank. Please send this and future payments to our new account ending 7731.\n\nTo confirm the change, call me at (555) 555-0199.\n\nKyle Mercer\nHarbor Paving`),
  danaBank: () => mail("Dana Whitfield", "dana@harborpaving.com", "New bank details", "Harbor Paving has switched banks. Our new account is at Piedmont Savings Bank, ending 5520.\n\nDana"),
  contact: () => mail("Dana Whitfield", "dana@harborpaving.com", "New billing contact", "Harbor Paving has a new billing contact. Our new number is (555) 555-0166 and please use ar@harborpaving.com going forward.\n\nDana"),
  vendor: () => mail("Alma Reyes", "alma@cedarridgelandscaping.com", "New vendor setup", "We would like to be set up as a vendor. Cedar Ridge Landscaping banks at Union Harbor Credit Union, account ending 2946.\n\nAlma"),
  payroll: (from = "sam@ridgelinebuilders.com") => mail("Sam Whitlock", from, "Direct deposit", "Hi Priya, please move my direct deposit to my new account at Quickline Bank, ending 3358. Sam"),
  news: () => mail("Contractor Weekly", "news@contractorweekly.com", "Bank account safety", "Five tips to keep changed bank accounts from hurting you.\nUnsubscribe"),
};
