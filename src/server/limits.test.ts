import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { db, openLocal } from "@/db/client";
import * as t from "@/db/schema";
import { entryHash } from "./journal";
import { mayAskModel, MODEL_LIMITS, startedLastHour, sweepOld } from "./limits";

const settings = { evidenceRule: true, frozen: false, autoPayUnderCents: 1_000_000 };
const company = async (id: string, daysOld = 0) => (await db()).insert(t.workspaces).values({ id, name: id, simNow: "2026-09-14T13:00:00.000Z", settings, createdAt: new Date(Date.now() - daysOld * 86_400_000).toISOString() });
const call = (workspaceId: string, n: number, mode: "live" | "recorded" = "live") => ({ id: `${workspaceId}_${mode}_${n}`, workspaceId, agent: "reader", model: "m", mode, inputTokens: 1, outputTokens: 1, ms: 1 });

beforeAll(() => { (globalThis as { __countersignDb?: unknown }).__countersignDb = openLocal("memory"); });

describe("limits that hold across servers", () => {
  it("stops real model calls for one company, not for the next, and ignores saved answers", async () => {
    await company("ws_a"); await company("ws_b");
    const d = await db();
    await d.insert(t.modelCalls).values(Array.from({ length: MODEL_LIMITS.perWorkspaceHour }, (_, n) => call("ws_a", n)));
    await d.insert(t.modelCalls).values(Array.from({ length: MODEL_LIMITS.perWorkspaceHour }, (_, n) => call("ws_b", n, "recorded")));
    expect(await mayAskModel("ws_a")).toBe(false);
    expect(await mayAskModel("ws_b")).toBe(true);
  });
  it("counts a call that failed, but not a reading by plain code", async () => {
    await company("ws_c");
    const d = await db(), rows = (model: string, from: number) => Array.from({ length: MODEL_LIMITS.perWorkspaceHour }, (_, n) => ({ ...call("ws_c", from + n), mode: "rules" as const, model }));
    await d.insert(t.modelCalls).values(rows("rules", 0));
    expect(await mayAskModel("ws_c")).toBe(true);
    await d.insert(t.modelCalls).values(rows("m", 1000));
    expect(await mayAskModel("ws_c")).toBe(false);
  });
  it("does not count the attack lab's companies", async () => {
    const before = await startedLastHour();
    await company("ws_a_lab_12345678");
    expect(await startedLastHour()).toBe(before);
  });
  it("clears a company after its cookie has run out, and nothing else", async () => {
    await company("ws_old", 9); await company("ws_week", 6);
    const d = await db();
    await d.insert(t.modelCalls).values(call("ws_old", 0));
    expect(await sweepOld()).toBe(1);
    expect((await d.select().from(t.workspaces)).map((w) => w.id)).toEqual(expect.arrayContaining(["ws_a", "ws_b", "ws_week"]));
    expect(await d.select().from(t.modelCalls).where(eq(t.modelCalls.workspaceId, "ws_old"))).toHaveLength(0);
  });
  it("seals a journal entry with the server's key", () => {
    const e = { id: "jr_1", caseId: null, actor: "code", type: "x", title: "One", data: {}, at: "2026-09-14T13:00:00.000Z" };
    const seal = entryHash("0", e), old = process.env.APP_SECRET;
    process.env.APP_SECRET = "another server";
    try { expect(entryHash("0", e)).not.toBe(seal); } finally { if (old === undefined) delete process.env.APP_SECRET; else process.env.APP_SECRET = old; }
  });
});
