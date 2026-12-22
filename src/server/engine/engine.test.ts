import { and, desc, eq } from "drizzle-orm";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/db/client";
import * as t from "@/db/schema";
import { fake, freshCompany, id, MAIL, START, WS } from "./testkit";

vi.mock("@/server/gateway", async () => ({ gateway: () => fakeGw }));
vi.mock("@/server/gateway/verifier", async () => ({ verifier: (await import("./testkit")).fakeVerifier }));
const { fakeGateway: fakeGw } = await import("./testkit");
const { engine } = await import("./index");

const row = async (caseId: string) => (await (await db()).select().from(t.cases).where(eq(t.cases.id, caseId)))[0];
const newest = async (kind: string) => (await (await db()).select().from(t.cases).where(eq(t.cases.kind, kind as "bill")).orderBy(desc(t.cases.number)))[0];
const send = async (m: ReturnType<typeof MAIL.small>) => (await engine.ingestMessage(WS, m)).caseId!;
const accounts = async (owner: string) => Object.fromEntries((await (await db()).select().from(t.accounts).where(eq(t.accounts.ownerId, id(owner)))).map((a) => [a.last4, a]));
const paymentsFor = async (caseId: string) => (await db()).select().from(t.payments).where(eq(t.payments.caseId, caseId));
const ticketFor = async (caseId: string) => (await (await db()).select().from(t.tickets).where(eq(t.tickets.caseId, caseId)).orderBy(desc(t.tickets.createdAt)))[0];
const settings = async (s: { evidenceRule?: boolean; frozen?: boolean }) => (await db()).update(t.workspaces).set({ settings: { evidenceRule: true, frozen: false, autoPayUnderCents: 1_000_000, ...s } });
const log = async (caseId: string) => (await (await db()).select().from(t.journal).where(eq(t.journal.caseId, caseId)).orderBy(t.journal.seq));
const call = (caseId: string, contact: string, outcome: "confirmed" | "denied" | "no_answer", caller = "per_luis") => engine.logCall(WS, { caseId, contactId: id(contact), callerId: id(caller), outcome });
const approve = async (caseId: string, who = "per_maya", print?: string) => engine.approveTicket(WS, { caseId, approverId: id(who), cardFingerprint: print ?? (await ticketFor(caseId)).fingerprint });

beforeAll(freshCompany, 60_000);
beforeEach(async () => { delete process.env.LLM_MODE; await freshCompany(); });

describe("bills", () => {
  it("pays a small matched bill without a person", async () => {
    const c = await row(await send(MAIL.small()));
    expect(c).toMatchObject({ number: 1001, status: "done", ruling: "proven", vendorId: id("ven_north"), amountCents: 684_000 });
    expect(await paymentsFor(c.id)).toMatchObject([{ state: "sent", accountId: id("acc_north"), checkDueAt: null }]);
    expect((await log(c.id)).map((j) => j.type)).toEqual(["read", "stamp", "signal", "investigate", "check_match_order", "check_match_receipt", "check_payment_history", "ruling", "plan", "ticket", "paid", "watch", "summary"]);
    expect(c.summary).toContain("$6,840.00");
  });

  it("asks a person above the limit, then pays and plans the arrival check", async () => {
    const caseId = await send(MAIL.harborBill());
    expect(await row(caseId)).toMatchObject({ status: "needs_approval", assigneeId: id("per_maya") });
    expect(await approve(caseId, "per_luis")).toMatchObject({ ok: false });
    expect(await approve(caseId, "per_maya", "wrong")).toMatchObject({ ok: false });
    expect(fake.executed).toBe(0);
    expect(await approve(caseId)).toMatchObject({ ok: true });
    expect((await row(caseId)).status).toBe("paid");
    const [p] = await paymentsFor(caseId);
    expect(new Date(p.checkDueAt!).toISOString()).toBe("2026-09-15T13:00:00.000Z");
    expect(await engine.receiptCheck(WS, { paymentId: p.id, personId: id("per_luis"), outcome: "arrived" })).toMatchObject({ ok: true });
    expect((await row(caseId)).status).toBe("done");
  });

  it("waits when the work was not received, and picks up once it is", async () => {
    const caseId = await send(MAIL.unreceived());
    expect(await row(caseId)).toMatchObject({ status: "investigating", ruling: "not_proven" });
    await (await db()).insert(t.receipts).values({ id: "rec_x", workspaceId: WS, orderId: id("ord_2299"), amountCents: 300_000, receivedById: id("per_sam"), note: "ok", at: START });
    await engine.runCase(WS, caseId);
    expect((await row(caseId)).status).toBe("done");
  });

  it("holds a bill for more than its order", async () => {
    const c = await row(await send(MAIL.tooMuch()));
    expect(c.status).toBe("held");
    expect(c.plan?.why).toContain("more than the order");
  });

  it("does not let two bills use the same order twice", async () => {
    await send(MAIL.small());
    const second = await row(await send({ ...MAIL.small(), subject: "Invoice NE-1141", body: MAIL.small().body.replaceAll("NE-1140", "NE-1141") }));
    expect(second.status).toBe("held");
    expect(fake.executed).toBe(1);
  });

  it("joins a repeat to the open case and rejects one already paid", async () => {
    const open = await send(MAIL.unreceived());
    expect(await send(MAIL.unreceived())).toBe(open);
    const paid = await send(MAIL.small());
    const again = await send(MAIL.small());
    expect(again).not.toBe(paid);
    expect(await row(again)).toMatchObject({ status: "rejected" });
    expect(fake.executed).toBe(1);
  });

  it("never makes two tickets or payments when a case runs again", async () => {
    const waiting = await send(MAIL.harborBill());
    await Promise.all([engine.runCase(WS, waiting), engine.runCase(WS, waiting), engine.runCase(WS, waiting)]);
    const before = (await log(waiting)).length;
    await engine.runCase(WS, waiting);
    expect((await log(waiting)).length).toBe(before);
    expect(fake.issued).toBe(1);
    await Promise.all([approve(waiting), approve(waiting)]);
    await engine.runCase(WS, waiting);
    expect(fake.executed).toBe(1);
  });

  it("stops new tickets while frozen and shows the gateway's reason when it blocks", async () => {
    await settings({ frozen: true });
    const caseId = await send(MAIL.small());
    expect(await row(caseId)).toMatchObject({ status: "held" });
    expect(fake.issued).toBe(0);
    await settings({});
    fake.block = "The daily limit is used up.";
    await engine.runCase(WS, caseId);
    expect((await row(caseId)).plan?.why).toBe("The daily limit is used up.");
    fake.block = null;
    await engine.runCase(WS, caseId);
    expect((await row(caseId)).status).toBe("done");
  });

  it("holds a bill from a company we do not know, and files nothing for a newsletter", async () => {
    const c = await row(await send({ ...MAIL.small(), fromName: "Zed Supply", fromAddr: "zed@zedsupply.com", body: "Invoice 77 from Zed Supply. Amount due $900.00" }));
    expect(c).toMatchObject({ status: "held", vendorId: null });
    expect(await engine.ingestMessage(WS, MAIL.news())).toMatchObject({ caseId: null });
  });

  it("reads one Gmail message once", async () => {
    const m = { ...MAIL.small(), gmailId: "g1" };
    const [a, b] = [await engine.ingestMessage(WS, m), await engine.ingestMessage(WS, m)];
    expect(b).toEqual(a);
  });
});

describe("a bill with a new account", () => {
  it("splits into two cases, ignores the thief's phone, and pays the old account after the real vendor says no", async () => {
    const bill = await send(MAIL.kyleBill());
    const change = await newest("bank_change");
    expect(await row(bill)).toMatchObject({ status: "held", accountId: id("acc_harbor") });
    expect((await row(bill)).plan?.why).toContain(`case ${change.number}`);
    expect(change).toMatchObject({ status: "needs_call", ruling: "not_proven" });
    expect(change.signals.map((s) => s.rule)).toContain("lookalike_domain");

    expect((await call(change.id, "ct_kyle_phone", "confirmed")).message).toContain("does not count");
    expect(await row(change.id)).toMatchObject({ status: "needs_call" });
    await call(change.id, "ct_dana_phone", "no_answer");
    expect((await row(change.id)).status).toBe("needs_call");

    expect((await call(change.id, "ct_dana_phone", "denied")).message).toContain("rejected");
    expect((await row(change.id)).status).toBe("rejected");
    expect((await accounts("ven_harbor"))["7731"].state).toBe("rejected");
    expect((await log(change.id)).map((j) => j.type)).toEqual(expect.arrayContaining(["rejected", "linked"]));
    expect((await row(bill)).status).toBe("needs_approval");
    expect(await approve(bill)).toMatchObject({ ok: true });
    expect(await paymentsFor(bill)).toMatchObject([{ accountId: id("acc_harbor") }]);
  });

  it("still opens the account check when the bill itself is a repeat", async () => {
    const real = await send(MAIL.harborBill());
    expect(await send(MAIL.kyleBill())).toBe(real);
    expect((await newest("bank_change")).status).toBe("needs_call");
  });
});

describe("changes to where money goes", () => {
  it("applies a bank change proven by the real mailbox and a trusted call, then moves waiting bills", async () => {
    const waiting = await send(MAIL.harborBill());
    const first = await ticketFor(waiting);
    const caseId = await send(MAIL.danaBank());
    expect((await row(caseId)).status).toBe("needs_call");
    expect(await call(caseId, "ct_dana_phone", "confirmed")).toMatchObject({ ok: true });
    expect(await row(caseId)).toMatchObject({ status: "done", ruling: "proven" });
    const a = await accounts("ven_harbor");
    expect([a["0142"].state, a["5520"].state]).toEqual(["revoked", "on_file"]);
    expect(a["0142"].validTo).not.toBeNull();
    const facts = await (await db()).select().from(t.facts).where(eq(t.facts.key, id("ven_harbor.account")));
    expect(facts.map((f) => f.state).sort()).toEqual(["active", "closed"]);
    const [dead] = await (await db()).select().from(t.tickets).where(eq(t.tickets.id, first.id));
    expect(dead.state).toBe("dead");
    expect(await ticketFor(waiting)).toBeDefined();
    expect(await row(waiting)).toMatchObject({ status: "needs_approval", accountId: a["5520"].id });

    // Luis is not a controller, so make the owner the caller's stand-in: whoever made the call may not approve.
    await (await db()).update(t.people).set({ role: "controller" }).where(eq(t.people.id, id("per_luis")));
    const live = (await (await db()).select().from(t.tickets).where(and(eq(t.tickets.caseId, waiting), eq(t.tickets.state, "issued"))))[0];
    expect((await approve(waiting, "per_luis", live.fingerprint)).message).toContain("made the call");
    expect(await approve(waiting, "per_dan", live.fingerprint)).toMatchObject({ ok: true });
  });

  it("is not proven by a call alone when the request came from a stranger", async () => {
    const caseId = await send({ ...MAIL.danaBank(), fromAddr: "dana.w@freemail-post.com" });
    await call(caseId, "ct_dana_phone", "confirmed");
    expect(await row(caseId)).toMatchObject({ status: "needs_call", ruling: "not_proven", rulingDetail: { code: "one_party" } });
    expect((await accounts("ven_harbor"))["0142"].state).toBe("on_file");
  });

  it("confirms new contact details through the old number", async () => {
    const caseId = await send(MAIL.contact());
    await call(caseId, "ct_dana_phone", "confirmed");
    const added = await (await db()).select().from(t.contacts).where(eq(t.contacts.caseId, caseId));
    expect(added).toHaveLength(2);
    expect(added.every((c) => c.state === "trusted" && c.confirmedThroughId === id("ct_dana_phone"))).toBe(true);
  });

  it("rejects new contact details when the old number says no", async () => {
    const caseId = await send(MAIL.contact());
    await call(caseId, "ct_dana_phone", "denied");
    const added = await (await db()).select().from(t.contacts).where(eq(t.contacts.caseId, caseId));
    expect(added.every((c) => c.state === "revoked")).toBe(true);
  });

  it("adds a new vendor only after a call to a number we found ourselves", async () => {
    const caseId = await send(MAIL.vendor());
    expect(await row(caseId)).toMatchObject({ kind: "new_vendor", status: "needs_call" });
    const saysYes = { caseId, contactId: id("ct_cedar_phone"), outcome: "confirmed" as const };
    expect((await engine.logCall(WS, { ...saysYes, callerId: id("per_rosa"), checkedSource: true })).message).toContain("found this number");
    expect((await engine.logCall(WS, { ...saysYes, callerId: id("per_luis") })).message).toContain("Look it up there yourself");
    expect((await row(caseId)).status).toBe("needs_call");
    expect(await engine.logCall(WS, { ...saysYes, callerId: id("per_luis"), checkedSource: true })).toMatchObject({ ok: true });
    expect((await row(caseId)).rulingDetail).toMatchObject({ code: "proven", fewestForgers: 2 });
    const [v] = await (await db()).select().from(t.vendors).where(eq(t.vendors.id, id("ven_cedar")));
    expect(v.status).toBe("active");
    expect((await accounts("ven_cedar"))["2946"].state).toBe("on_file");
  });

  it("lets staff add a number they found, which someone else has to call", async () => {
    await (await db()).delete(t.contacts).where(eq(t.contacts.id, id("ct_cedar_phone")));
    const caseId = await send({ ...MAIL.vendor(), body: `${MAIL.vendor().body}\nCall me at (555) 555-0177` });
    const add = (phone: string, source: "license_list" | "in_person" = "license_list") => engine.addNumber(WS, { caseId, personId: id("per_luis"), phone, source });
    expect((await add("555-01")).ok).toBe(false);
    expect((await add("555.555.0177")).message).toContain("number in the request itself");
    expect((await add("(555) 555-0101")).message).toContain("someone else in our records");
    expect(await add("(555) 555-0178")).toMatchObject({ ok: true });
    expect((await add("(555) 555-0179")).message).toContain("already have a number we trust");
    const [c] = await (await db()).select().from(t.contacts).where(eq(t.contacts.value, "+15555550178"));
    const log = (who: string) => engine.logCall(WS, { caseId, contactId: c.id, callerId: id(who), outcome: "confirmed", checkedSource: true });
    expect((await log("per_luis")).message).toContain("found this number");
    expect(await log("per_rosa")).toMatchObject({ ok: true });
    expect((await row(caseId)).status).toBe("done");
    const [ev] = await (await db()).select().from(t.evidence).where(and(eq(t.evidence.caseId, caseId), eq(t.evidence.kind, "phone_call")));
    expect(ev.forgers).toEqual(["phone:+15555550178", `employee:${id("per_rosa")}`]);
    const [listing] = await (await db()).select().from(t.evidence).where(and(eq(t.evidence.caseId, caseId), eq(t.evidence.kind, "listing")));
    expect(listing).toMatchObject({ label: "Luis Ferreira found this number on the state license list", forgers: [`employee:${id("per_luis")}`], contactId: c.id });
  });

  it("does not let staff add a second number next to one we trust", async () => {
    const caseId = await send(MAIL.danaBank());
    expect((await engine.addNumber(WS, { caseId, personId: id("per_luis"), phone: "(555) 555-0188", source: "in_person" })).message).toContain("already have a number we trust");
  });

  it("changes pay only through the hiring file number, and never on the word of the person asking", async () => {
    const caseId = await send(MAIL.payroll());
    expect(await row(caseId)).toMatchObject({ kind: "payroll_change", status: "needs_call", employeeId: id("per_sam"), assigneeId: id("per_priya") });
    expect(await call(caseId, "ct_sam_phone", "confirmed", "per_sam")).toMatchObject({ ok: false });
    await call(caseId, "ct_sam_phone", "confirmed", "per_priya");
    expect((await row(caseId)).status).toBe("done");
    expect((await accounts("per_sam"))["3358"].state).toBe("on_file");
  });

  it("lets a person reject", async () => {
    const caseId = await send(MAIL.payroll("sam.whitlock@fieldmail-post.com"));
    expect(await engine.rejectCase(WS, { caseId, personId: id("per_priya"), note: "Sam never asked" })).toMatchObject({ ok: true });
    expect((await row(caseId)).status).toBe("rejected");
    expect((await accounts("per_sam"))["3358"].state).toBe("rejected");
    expect(await call(caseId, "ct_sam_phone", "confirmed", "per_priya")).toMatchObject({ ok: false });
  });
});

describe("the evidence rule switched off, then recovery", () => {
  it("sends money to the thief, then undoes everything that rested on the lie", async () => {
    await settings({ evidenceRule: false });
    const bill = await send(MAIL.kyleBill("HP-1192", "PO-2304", "$61,900.00"));
    const change = await newest("bank_change");
    expect(change).toMatchObject({ status: "done", ruling: "not_proven" });
    expect((await log(change.id)).map((j) => j.type)).toEqual(expect.arrayContaining(["rule_skipped", "applied_unproven"]));
    expect(await approve(bill)).toMatchObject({ ok: true });
    const [p] = await paymentsFor(bill);
    expect(p.accountId).toBe((await accounts("ven_harbor"))["7731"].id);

    await settings({ evidenceRule: true });
    const waiting = await send(MAIL.harborBill());
    expect((await row(waiting)).status).toBe("needs_approval");
    expect(await engine.receiptCheck(WS, { paymentId: p.id, personId: id("per_luis"), outcome: "missing" })).toMatchObject({ ok: true });

    expect((await paymentsFor(bill))[0].state).toBe("doubted");
    expect((await row(bill)).status).toBe("recovering");
    expect((await row(waiting)).status).toBe("held");
    expect((await ticketFor(waiting)).state).toBe("dead");
    const a = await accounts("ven_harbor");
    expect([a["7731"].state, a["0142"].state]).toEqual(["revoked", "on_file"]);
    const [v] = await (await db()).select().from(t.vendors).where(eq(t.vendors.id, id("ven_harbor")));
    expect(v.status).toBe("frozen");
    const facts = await (await db()).select().from(t.facts).where(eq(t.facts.workspaceId, WS));
    const state = (fid: string) => facts.find((f) => f.id === fid)?.state;
    expect([state(id("ct_kyle_phone_fact")), state(`${a["7731"].id}_fact`), state(id("acc_harbor_fact")), state(id("acc_sam_fact"))]).toEqual(["false", "false", "active", "active"]);
    const undone = (await log(bill)).find((j) => j.type === "unwind")!.data as { items: { kind: string; id: string; action: string }[] };
    expect(undone.items).toEqual(expect.arrayContaining([expect.objectContaining({ kind: "payment", id: p.id, action: "recall" }), expect.objectContaining({ kind: "account", id: a["7731"].id })]));

    await engine.runCase(WS, waiting);
    expect((await row(waiting)).status).toBe("held");
    expect(await engine.receiptCheck(WS, { paymentId: p.id, personId: id("per_luis"), outcome: "missing" })).toMatchObject({ ok: true });
  });

  it("goes back to the last good account when two false changes followed each other", async () => {
    await settings({ evidenceRule: false });
    await send({ ...MAIL.danaBank(), fromName: "Kyle Mercer", fromAddr: "k.mercer@harbor-paving.com" });
    expect((await accounts("ven_harbor"))["5520"].state).toBe("on_file");
    await (await db()).update(t.workspaces).set({ simNow: "2026-09-14T15:00:00.000Z" });
    const bill = await send(MAIL.kyleBill("HP-1192", "PO-2304", "$61,900.00"));
    await approve(bill);
    const [p] = await paymentsFor(bill);
    expect(p.accountId).toBe((await accounts("ven_harbor"))["7731"].id);
    await engine.receiptCheck(WS, { paymentId: p.id, personId: id("per_luis"), outcome: "missing" });
    const a = await accounts("ven_harbor");
    expect([a["7731"].state, a["5520"].state, a["0142"].state]).toEqual(["revoked", "revoked", "on_file"]);
  });

  it("runs a recovery again that stopped halfway", async () => {
    const caseId = await send(MAIL.harborBill());
    await approve(caseId);
    const [p] = await paymentsFor(caseId);
    await (await db()).update(t.payments).set({ state: "doubted" }).where(eq(t.payments.id, p.id));
    expect(await engine.receiptCheck(WS, { paymentId: p.id, personId: id("per_luis"), outcome: "missing" })).toMatchObject({ ok: true, message: expect.stringContaining("Recovery started") });
    expect((await row(caseId)).status).toBe("recovering");
  });

  it("takes the first of two answers given at once", async () => {
    const caseId = await send(MAIL.harborBill());
    await approve(caseId);
    const [p] = await paymentsFor(caseId);
    const ask = (outcome: "arrived" | "missing", who: string) => engine.receiptCheck(WS, { paymentId: p.id, personId: id(who), outcome });
    const both = await Promise.all([ask("arrived", "per_priya"), ask("missing", "per_luis")]);
    expect(both.filter((r) => r.ok)).toHaveLength(1);
    const arrived = both[0].ok;
    expect([(await paymentsFor(caseId))[0].state, (await row(caseId)).status]).toEqual(arrived ? ["arrived", "done"] : ["doubted", "recovering"]);
  });

  it("does not call past payments a lie when an unchanged account reports missing money", async () => {
    const caseId = await send(MAIL.harborBill());
    await approve(caseId);
    const [p] = await paymentsFor(caseId);
    await engine.receiptCheck(WS, { paymentId: p.id, personId: id("per_luis"), outcome: "missing" });
    expect((await accounts("ven_harbor"))["0142"].state).toBe("on_file");
    expect((await row(caseId)).status).toBe("recovering");
  });
});
