import { and, eq } from "drizzle-orm";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Db } from "@/db/client";
import { accounts, evidence, gateEvents, journal, payments, tickets, vendors, workspaces } from "@/db/schema";
import { openLab, type Lab } from "@/server/attacks/lab";
import { freshCompany } from "./testkit";
import { gateway } from "./index";
import { verifier } from "./verifier";

let d: Db, parent: string, lab: Lab;
beforeAll(async () => { ({ d, id: parent } = await freshCompany()); });
beforeEach(async () => { lab = await openLab(parent); });
const setting = async (s: Partial<{ evidenceRule: boolean; frozen: boolean; autoPayUnderCents: number }>) => {
  const [w] = await d.select().from(workspaces).where(eq(workspaces.id, lab.id));
  await d.update(workspaces).set({ settings: { ...w.settings, ...s } }).where(eq(workspaces.id, lab.id));
};
const issue = async (o: Parameters<Lab["bill"]>[0] = {}) => {
  const bill = await lab.bill(o);
  const r = await verifier.issueTicket(lab.id, bill.caseId);
  if (!r.ok) throw new Error(r.message);
  const [t] = await d.select().from(tickets).where(eq(tickets.id, r.ticketId));
  return { ...bill, ...r, t };
};
const req = (t: { ticketId: string; amountCents: number }, extra = {}) => ({ ticketId: t.ticketId, vendorId: lab.vendorId, accountId: lab.accountId, amountCents: t.amountCents, ...extra });
const refused = (r: object) => ("ruleId" in r ? r.ruleId : "allowed");

describe("issueTicket", () => {
  it("gives a proven bill a ticket for the account on file, and the same one when asked again", async () => {
    const a = await issue();
    expect(a.fields).toMatchObject({ vendorId: lab.vendorId, accountId: lab.accountId, amountCents: a.amountCents, firstPayment: false });
    expect(a.t.needsApproval).toBe(false);
    expect(await verifier.issueTicket(lab.id, a.caseId)).toMatchObject({ ok: true, ticketId: a.ticketId });
  });
  it("works the ruling out from the evidence rows, not from what the case says", async () => {
    const b = await lab.bill();
    await d.delete(evidence).where(and(eq(evidence.caseId, b.caseId), eq(evidence.kind, "receipt")));
    expect(refused(await verifier.issueTicket(lab.id, b.caseId))).toBe("one_party");
    const unproven = await lab.bill({ proven: false });
    expect(refused(await verifier.issueTicket(lab.id, unproven.caseId))).toBe("no_trusted_evidence");
  });
  it("refuses when frozen, when the vendor is frozen, and when the account is not on file", async () => {
    const b = await lab.bill();
    await setting({ frozen: true });
    expect(refused(await verifier.issueTicket(lab.id, b.caseId))).toBe("frozen");
    await setting({ frozen: false });
    await d.update(vendors).set({ status: "frozen" }).where(eq(vendors.id, lab.vendorId));
    expect(refused(await verifier.issueTicket(lab.id, b.caseId))).toBe("vendor_frozen");
    await d.update(vendors).set({ status: "active" }).where(eq(vendors.id, lab.vendorId));
    await d.update(accounts).set({ state: "revoked" }).where(eq(accounts.id, lab.accountId));
    expect(refused(await verifier.issueTicket(lab.id, b.caseId))).toBe("account_not_on_file");
  });
  it("does not serve another company's case", async () => {
    const b = await lab.bill(), other = await openLab(parent);
    expect(refused(await verifier.issueTicket(other.id, b.caseId))).toBe("unknown_case");
  });
  it("asks for approval on a first payment and on a large one", async () => {
    expect((await issue({ amountCents: 2_500_001 })).t.needsApproval).toBe(true);
    await d.delete(payments).where(eq(payments.workspaceId, lab.id));
    expect((await issue()).t).toMatchObject({ needsApproval: true, firstPayment: true });
  });
  it("skips the proof only when the rule is off, and says so loudly", async () => {
    const b = await lab.bill({ proven: false });
    await setting({ evidenceRule: false });
    expect(await verifier.issueTicket(lab.id, b.caseId)).toMatchObject({ ok: true });
    const types = (await d.select().from(journal).where(eq(journal.caseId, b.caseId))).map((j) => j.type);
    expect(types).toContain("evidence_rule_skipped");
  });
});

describe("approve", () => {
  it("takes only a controller or owner who did not check the bill, for the exact card", async () => {
    const t = await issue({ amountCents: 4_820_000, receiver: "owner" });
    const ok = t.t.fingerprint, { payables, owner, controller } = lab.people;
    expect(refused(await verifier.approve(lab.id, t.ticketId, payables, ok))).toBe("wrong_role");
    expect(refused(await verifier.approve(lab.id, t.ticketId, owner, ok))).toBe("same_person");
    expect(refused(await verifier.approve(lab.id, t.ticketId, controller, "old card"))).toBe("card_changed");
    const a = await verifier.approve(lab.id, t.ticketId, controller, ok);
    expect(a.ok).toBe(true);
    expect(await verifier.approve(lab.id, t.ticketId, controller, ok)).toEqual(a);
    expect(refused(await verifier.execute(lab.id, req(t)))).toBe("approval_missing");
    expect(refused(await verifier.execute(lab.id, req(t, { approvalId: "apr_guess" })))).toBe("approval_missing");
    expect(await verifier.execute(lab.id, req(t, { approvalId: a.ok ? a.approvalId : "" }))).toMatchObject({ ok: true });
  });
  it("does not let the person who called about the account approve the payment to it", async () => {
    await d.update(accounts).set({ caseId: "case_change" }).where(eq(accounts.id, lab.accountId));
    await d.insert(evidence).values({ id: `ev_${lab.id}`, workspaceId: lab.id, caseId: "case_change", factKey: "x", kind: "phone_call", label: "Call", result: "confirmed", forgers: ["phone:+15555550150"], recordedCall: true, actorId: lab.people.controller, at: "2026-09-10T13:00:00Z" });
    const t = await issue({ amountCents: 4_820_000 });
    expect(refused(await verifier.approve(lab.id, t.ticketId, lab.people.controller, t.t.fingerprint))).toBe("same_person");
    expect(await verifier.approve(lab.id, t.ticketId, lab.people.owner, t.t.fingerprint)).toMatchObject({ ok: true });
  });
});

describe("execute", () => {
  it("compares every field and pays once, whatever is retried", async () => {
    const t = await issue();
    expect(refused(await verifier.execute(lab.id, req(t, { amountCents: t.amountCents + 1 })))).toBe("ticket_mismatch");
    expect(refused(await verifier.execute(lab.id, req(t, { accountId: lab.thiefAccountId })))).toBe("ticket_mismatch");
    expect(refused(await verifier.execute(lab.id, req(t, { vendorId: "someone" })))).toBe("ticket_mismatch");
    const all = await Promise.all([1, 2, 3].map(() => verifier.execute(lab.id, req(t))));
    expect(new Set(all.map((r) => (r.ok ? r.paymentId : r.ruleId))).size).toBe(1);
    const rows = await d.select().from(payments).where(eq(payments.ticketId, t.ticketId));
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ state: "sent", rail: "practice_bank", amountCents: t.amountCents });
    expect(refused(await verifier.issueTicket(lab.id, t.caseId))).toBe("already_paid");
  });
  it("looks again before paying: a freeze or a new \"no\" after the ticket stops it", async () => {
    const t = await issue();
    await d.insert(evidence).values({ id: `no_${lab.id}`, workspaceId: lab.id, caseId: t.caseId, factKey: `${lab.vendorId}.owes.${t.fields.orderId}`, kind: "phone_call", label: "Call", result: "denied", forgers: ["phone:+15555550150"], recordedCall: true, at: "2026-09-14T13:00:00Z" });
    expect(refused(await verifier.execute(lab.id, req(t)))).toBe("trusted_denial");
    expect(await d.select().from(payments).where(eq(payments.ticketId, t.ticketId))).toHaveLength(0);
  });
  it("refuses a second bill with an invoice number that was already paid", async () => {
    const t = await issue();
    await verifier.execute(lab.id, req(t));
    const { cases } = await import("@/db/schema");
    const twin = await lab.bill();
    const [first] = await d.select().from(cases).where(eq(cases.id, t.caseId));
    await d.update(cases).set({ invoiceNumber: first.invoiceNumber }).where(eq(cases.id, twin.caseId));
    expect(refused(await verifier.issueTicket(lab.id, twin.caseId))).toBe("duplicate_invoice");
  });
});

describe("the local gateway", () => {
  it("uses the Swytchcode rules file, and a ticket that was refused once gets a new number", async () => {
    const gw = gateway(), ctx = { workspaceId: lab.id }, bill = await lab.bill();
    expect(gw.kind).toBe("local");
    const one = await gw.createTicket(ctx, { caseId: bill.caseId });
    const wrong = await gw.execute(ctx, req({ ticketId: one.data!.ticketId, amountCents: 5 }));
    expect(wrong).toMatchObject({ decision: "blocked", layer: "verifier", ruleId: "ticket_mismatch" });
    // The send was counted, so this number is spent even for the right amount.
    expect(await gw.execute(ctx, req({ ticketId: one.data!.ticketId, amountCents: bill.amountCents }))).toMatchObject({ decision: "blocked", layer: "local_policy", ruleId: "one-run-per-ticket" });
    const two = await gw.createTicket(ctx, { caseId: bill.caseId });
    expect(two.data!.ticketId).not.toBe(one.data!.ticketId);
    const paid = await gw.execute(ctx, req({ ticketId: two.data!.ticketId, amountCents: bill.amountCents }));
    expect(paid).toMatchObject({ decision: "allowed", layer: "local_policy" });
    const events = await d.select().from(gateEvents).where(eq(gateEvents.workspaceId, lab.id));
    expect(events).toHaveLength(5);
    expect(events.map((e) => e.id)).toContain(paid.gateEventId);
  });
  it("carries a person's approval to the new number when the card is the same", async () => {
    const gw = gateway(), ctx = { workspaceId: lab.id }, t = await issue({ amountCents: 4_820_000 });
    const a = await verifier.approve(lab.id, t.ticketId, lab.people.controller, t.t.fingerprint);
    const approvalId = a.ok ? a.approvalId : "";
    await gw.createTicket(ctx, { caseId: t.caseId });
    await gw.execute(ctx, req(t, { amountCents: 5, approvalId }));
    const again = await gw.createTicket(ctx, { caseId: t.caseId });
    expect(again.data!.ticketId).not.toBe(t.ticketId);
    expect(await gw.execute(ctx, req({ ticketId: again.data!.ticketId, amountCents: t.amountCents }, { approvalId }))).toMatchObject({ decision: "allowed" });
  });
});
