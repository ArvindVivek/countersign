/** What the engine says and does when the bank says no, or says nothing. Swytchcode, Stripe and Gmail are stand-ins. */
import { and, desc, eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { db } from "@/db/client";
import * as t from "@/db/schema";
import { setSwyRunner } from "@/server/gateway/swy";
import { fakeSwytchcode, type FakeWorld } from "@/server/gateway/testkit";
import { engine } from "./index";
import { freshCompany, id, MAIL, WS } from "./testkit";

let world: FakeWorld;
beforeAll(freshCompany, 60_000);
beforeEach(async () => {
  delete process.env.LLM_MODE;
  vi.stubEnv("GATEWAY", "swytchcode"); vi.stubEnv("ALERT_TO", ""); vi.stubEnv("VAULT_KEY", "practice"); vi.stubEnv("STRIPE_SECRET_KEY", ["sk", "test", "x"].join("_"));
  vi.spyOn(console, "error").mockImplementation(() => {});
  await freshCompany();
  await (await db()).update(t.accounts).set({ stripeAccountId: "acct_test" }).where(eq(t.accounts.id, id("acc_north")));
  world = fakeSwytchcode();
});
afterAll(() => { vi.unstubAllEnvs(); setSwyRunner(null); });
const row = async (caseId: string) => (await (await db()).select().from(t.cases).where(eq(t.cases.id, caseId)))[0];
const paid = async (caseId: string) => (await db()).select().from(t.payments).where(eq(t.payments.caseId, caseId));
const count = (tool: string) => world.calls.filter((c) => c.tool === tool).length;

it("keeps an unanswered payment open, tells the truth, and finishes it on the next run without a second execute", async () => {
  world.stripeLost = "silent";
  const caseId = (await engine.ingestMessage(WS, MAIL.small())).caseId!;
  expect(await row(caseId)).toMatchObject({ status: "held", plan: { why: expect.stringContaining("We do not know yet if the bank took this payment") } });
  expect(await paid(caseId)).toMatchObject([{ state: "waiting", rail: "stripe_sandbox" }]);
  expect(await engine.rejectCase(WS, { caseId, personId: id("per_dan") })).toMatchObject({ ok: false, message: expect.stringContaining("waiting at the bank") });

  world.stripeLost = null;
  await engine.runCase(WS, caseId);
  expect(count("countersign.payment.execute")).toBe(1);
  expect(await paid(caseId)).toMatchObject([{ state: "sent", rail: "stripe_sandbox", externalId: "tr_test" }]);
  expect(await row(caseId)).toMatchObject({ status: "done", plan: { action: "pay" } });
});

it("never rejects or resends an unanswered payment whose proof has fallen", async () => {
  world.stripeLost = "busy";
  const caseId = (await engine.ingestMessage(WS, MAIL.small())).caseId!;
  world.stripeLost = null;
  await (await db()).update(t.evidence).set({ result: "denied" }).where(and(eq(t.evidence.caseId, caseId), eq(t.evidence.kind, "receipt")));
  await engine.runCase(WS, caseId);
  expect(await row(caseId)).toMatchObject({ status: "held", plan: { why: expect.stringContaining("already at the bank") } });
  expect(count("stripe.transfer.create")).toBe(1);
});

it("marks a case paid when the money left but the run never finished", async () => {
  const caseId = (await engine.ingestMessage(WS, MAIL.small())).caseId!;
  await (await db()).update(t.cases).set({ status: "ready", closedAt: null }).where(eq(t.cases.id, caseId));
  await engine.runCase(WS, caseId);
  expect((await row(caseId)).status).toBe("done");
  expect(count("countersign.payment.execute")).toBe(1);
  expect(await paid(caseId)).toHaveLength(1);
});

it("does not say nothing was sent when our own answer got lost on the way back", async () => {
  // The verifier did its part and the bank call hangs, so only the outer call gives up.
  world.dropExecute = true;
  world.stripeLost = "silent";
  const caseId = (await engine.ingestMessage(WS, MAIL.small())).caseId!;
  expect((await row(caseId)).plan?.why).toContain("We do not know yet if the bank took this payment");
  const [e] = await (await db()).select().from(t.gateEvents).where(eq(t.gateEvents.tool, "countersign.payment.execute")).orderBy(desc(t.gateEvents.at));
  expect(e).toMatchObject({ decision: "error", ruleId: "bank_unknown" });
});
