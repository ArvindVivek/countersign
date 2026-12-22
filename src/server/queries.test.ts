import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { db, openLocal } from "@/db/client";
import * as t from "@/db/schema";
import { wid } from "./ids";
import * as q from "./queries";
import { createWorkspace } from "./seed";

let a = "", b = "";
beforeAll(async () => {
  (globalThis as { __countersignDb?: unknown }).__countersignDb = openLocal("memory");
  a = await createWorkspace();
  b = await createWorkspace({ name: "Second company" });
});
const view = async (short: string, acting?: string) => (await q.getCaseView(a, wid(a, short), acting ? wid(a, acting) : null))!;
const openBill = async () => (await q.listCases(a, { show: "needs", kind: "bill" }))[0];

describe("read models", () => {
  it("shell counts match the seeded company", async () => {
    const s = (await q.getShell(a))!;
    expect(s.actingAs.name).toBe("Maya Okafor");
    expect(s.people).toHaveLength(6);
    expect(s.counts).toEqual({ needsYou: 4, open: 6, blocked: 0, watching: 0 });
  });

  it("lists cases by group, with a plain next step", async () => {
    expect(await q.listCases(a)).toHaveLength(51);
    expect(await q.listCases(a, { show: "open" })).toHaveLength(6);
    const lake = (await q.listCases(a, { vendorId: wid(a, "ven_lakeview"), show: "needs" }))[0];
    expect(lake.nextStep).toBe("Call Owen Castillo at (555) 555-0107.");
    expect((await q.listCases(a, { kind: "payroll_change", show: "open" }))[0].vendorName).toBe("Sam Whitlock");
  });

  it("the card for a proven bill can be approved and shows the effect on a copy", async () => {
    const row = await openBill(), v = (await q.getCaseView(a, row.id, wid(a, "per_maya")))!, card = v.card!;
    expect(card).toMatchObject({ canApprove: true, whyNot: null, headline: "Pay $31,480.00 to Summit HVAC, account ending 3047", missing: [] });
    expect(card.fingerprint).toMatch(/^[0-9a-f]{64}$/);
    expect(card.goesTo).toMatchObject({ isNew: false, account: { last4: "3047" } });
    expect(card.proven.map((p) => p.by)).toEqual(["Rosa Delgado, Purchasing", "Sam Whitlock, Site manager"]);
    const left = card.changes.find((c) => c.label.startsWith("Left on order"))!;
    expect([left.before, left.after]).toEqual(["$31,480.00", "$0.00"]);
    // Looking at the card changes nothing.
    expect((await q.getCaseView(a, row.id))!.card!.changes).toEqual(card.changes);
    expect((await q.getCaseView(a, row.id, wid(a, "per_luis")))!.card).toMatchObject({ canApprove: false, whyNot: "Only the controller or the owner can approve a payment." });
  });

  it("never lets the sender's words into the card outside the quote", async () => {
    const [m] = await (await db()).select().from(t.messages).where(eq(t.messages.id, wid(a, "msg_bank_lakeview")));
    const v = await view("case_bank_lakeview", "per_maya"), { senderClaims, ...rest } = v.card!;
    expect(senderClaims).toBe("Please send future payments to our new account at Copperline Bank, ending 8812.");
    for (const line of m.body.split(/\n+/).filter((l) => l.length > 25)) expect(JSON.stringify(rest)).not.toContain(line);
    expect(rest).toMatchObject({ canApprove: false, whoCouldFake: "One party: Owen Castillo's mailbox.", goesTo: { isNew: true, account: { last4: "8812" }, onFile: { last4: "5093" } } });
    expect(rest.missing).toHaveLength(1);
    expect(v.callContact?.value).toBe("+15555550107");
  });

  it("shows the May contact as a broken chain and points at the contract number", async () => {
    const v = await view("case_contact_kyle");
    expect(v.chain).toMatchObject({ unbroken: false, brokenAt: wid(a, "ct_kyle_phone"), useInstead: wid(a, "ct_ven_harbor_phone") });
    const names = v.parties.map((p) => p.name);
    expect(names).toContain("Kyle Mercer's mailbox");
    expect(names).toContain("Whoever answers (555) 555-0199");
  });

  it("gives every party in every case a human name", async () => {
    for (const c of await q.listCases(a)) {
      const v = (await q.getCaseView(a, c.id))!;
      for (const p of v.parties) { expect(p.name).not.toContain(a); expect(p.kindLabel).toBeTruthy(); }
      expect(JSON.stringify(v.card)).not.toMatch(/undefined|NaN/);
    }
  });

  it("vendors, payments, map, journal, rules, story and search", async () => {
    const vendors = await q.listVendors(a), harbor = vendors.find((v) => v.name === "Harbor Paving")!;
    expect(vendors).toHaveLength(12);
    expect(harbor).toMatchObject({ chainOk: false, account: { last4: "0142", timesPaid: 3 } });
    const hv = (await q.getVendorView(a, harbor.id))!;
    expect(hv.payments.reduce((n, p) => n + p.amountCents, 0)).toBe(harbor.paidCents);
    expect(hv.facts.length).toBeGreaterThan(3);
    expect(await q.listPayments(a)).toHaveLength(38);
    expect(await q.getRecovery(a, (await q.listPayments(a))[0].id)).toBeNull();

    const map = await q.getMap(a), ids = new Set(map.nodes.map((n) => n.id));
    for (const e of map.edges) { expect(ids.has(e.from)).toBe(true); expect(ids.has(e.to)).toBe(true); }
    for (const s of map.signals) for (const e of s.entityIds) expect(ids.has(e), e).toBe(true);
    expect(map.signals.map((s) => s.rule)).toContain("shared_account");

    const j = await q.getJournal(a, 20);
    expect(j).toMatchObject({ intact: true, brokenAtSeq: null });
    expect(j.entries).toHaveLength(20);
    expect((await q.getPolicies(a)).every((p) => p.title && p.plain && p.rule)).toBe(true);
    expect(await q.getStory(a)).toMatchObject({ step: 0, marks: { approval: null, lost: null } });
    expect((await q.searchAll(a, "lakeview")).some((h) => h.kind === "vendor")).toBe(true);
    expect(await q.searchAll(a, "%")).toEqual([]);
  });

  it("shows a bank account once, however many requests named it", async () => {
    const d = await db(), ws = await createWorkspace(), owner = wid(ws, "ven_harbor"), row = { workspaceId: ws, ownerId: owner, bankName: "Quickline Bank", last4: "7731", fingerprint: "f7731" };
    const labels = async () => (await q.getMap(ws)).edges.filter((e) => e.from === owner && e.to === "account:f7731").map((e) => e.label);
    await d.insert(t.accounts).values({ ...row, id: wid(ws, "acc_first"), state: "rejected", validFrom: "2026-09-15T12:00:00Z" });
    expect(await labels()).toEqual(["refused account"]);
    await d.insert(t.accounts).values({ ...row, id: wid(ws, "acc_again"), state: "revoked", validFrom: "2026-09-16T12:00:00Z" });
    expect(await labels()).toEqual(["refused, once on file"]);
    await d.update(t.accounts).set({ state: "on_file" }).where(eq(t.accounts.id, wid(ws, "acc_again")));
    expect(await labels()).toEqual(["paid at"]);
  });

  it("spots an edited journal row", async () => {
    const d = await db(), [row] = await d.select().from(t.journal).where(eq(t.journal.workspaceId, b)).limit(1);
    await d.update(t.journal).set({ title: "Nothing to see here" }).where(eq(t.journal.seq, row.seq));
    expect(await q.getJournal(b)).toMatchObject({ intact: false, brokenAtSeq: row.seq });
    expect((await q.getJournal(a)).intact).toBe(true);
  });

  it("never returns another workspace's rows", async () => {
    const theirs = wid(b, "case_bank_lakeview");
    expect(await q.getCaseView(a, theirs)).toBeNull();
    expect(await q.getVendorView(a, wid(b, "ven_harbor"))).toBeNull();
    expect(await q.getRecovery(a, (await q.listPayments(b))[0].id)).toBeNull();
    expect(await q.listCases(a, { vendorId: wid(b, "ven_harbor") })).toEqual([]);
    const all = JSON.stringify([await q.getShell(a), await q.listCases(a), await q.listVendors(a), await q.listPayments(a), await q.getMap(a), await q.listGateEvents(a), await q.getJournal(a, 9999), await q.searchAll(a, "harbor"), await q.getStory(a)]);
    expect(all).not.toContain(b);
  });
});
