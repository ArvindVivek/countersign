/** The same engine against the real local gateway and verifier, so the two packages are proven to fit together. */
import { and, eq, inArray } from "drizzle-orm";
import { beforeAll, beforeEach, expect, it } from "vitest";
import { db } from "@/db/client";
import * as t from "@/db/schema";
import { engine } from "./index";
import { freshCompany, id, MAIL, WS } from "./testkit";

beforeAll(freshCompany, 60_000);
beforeEach(async () => { delete process.env.LLM_MODE; process.env.GATEWAY = "local"; await freshCompany(); });
const row = async (caseId: string) => (await (await db()).select().from(t.cases).where(eq(t.cases.id, caseId)))[0];
const live = async (caseId: string) => (await (await db()).select().from(t.tickets).where(and(eq(t.tickets.caseId, caseId), inArray(t.tickets.state, ["issued", "approved"]))))[0];
const paid = async (caseId: string) => (await db()).select().from(t.payments).where(eq(t.payments.caseId, caseId));

it("pays a small matched bill once", async () => {
  const { caseId } = await engine.ingestMessage(WS, MAIL.small());
  await engine.runCase(WS, caseId!);
  expect(await row(caseId!)).toMatchObject({ status: "done" });
  expect(await paid(caseId!)).toHaveLength(1);
});

it("pays a large bill after approval", async () => {
  const caseId = (await engine.ingestMessage(WS, MAIL.harborBill())).caseId!;
  expect(await row(caseId)).toMatchObject({ status: "needs_approval" });
  expect(await engine.approveTicket(WS, { caseId, approverId: id("per_maya"), cardFingerprint: (await live(caseId)).fingerprint })).toMatchObject({ ok: true });
  expect(await paid(caseId)).toMatchObject([{ state: "sent", accountId: id("acc_harbor") }]);
});

it("loses money only with the evidence rule off, then recovers", async () => {
  await (await db()).update(t.workspaces).set({ settings: { evidenceRule: false, frozen: false, autoPayUnderCents: 1_000_000 } });
  const caseId = (await engine.ingestMessage(WS, MAIL.kyleBill("HP-1192", "PO-2304", "$61,900.00"))).caseId!;
  expect(await engine.approveTicket(WS, { caseId, approverId: id("per_maya"), cardFingerprint: (await live(caseId)).fingerprint })).toMatchObject({ ok: true });
  const [p] = await paid(caseId);
  expect(p.accountId).not.toBe(id("acc_harbor"));
  expect(await engine.receiptCheck(WS, { paymentId: p.id, personId: id("per_luis"), outcome: "missing" })).toMatchObject({ ok: true });
  expect(await row(caseId)).toMatchObject({ status: "recovering" });
});
