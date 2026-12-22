import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it, vi } from "vitest";

/** Stands in for one browser: a cookie jar and a request address. */
const jar = new Map<string, string>();
vi.mock("next/cache", () => ({ refresh: () => undefined }));
vi.mock("next/server", () => ({ connection: async () => undefined }));
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ "x-forwarded-for": "203.0.113.7" }),
  cookies: async () => ({ get: (k: string) => (jar.has(k) ? { name: k, value: jar.get(k)! } : undefined), set: (k: string, v: string) => void jar.set(k, v), delete: (k: string) => void jar.delete(k) }),
}));
import * as act from "@/app/actions";
import { GET } from "@/app/api/health/route";
import { db, openLocal } from "@/db/client";
import * as t from "@/db/schema";
import { wid } from "@/server/ids";
import { getCaseView, getStory, listCases } from "@/server/queries";
import { currentWorkspaceId } from "@/server/workspace";

beforeAll(async () => {
  process.env.GATEWAY = "local"; process.env.LLM_MODE = "recorded";
  (globalThis as { __countersignDb?: unknown }).__countersignDb = openLocal("memory");
  await db();
});
const mail = { fromName: "Pat Doe", fromAddr: "pat@example.com", subject: "Hello", body: "Just saying thanks for lunch last week." };

describe("server actions", () => {
  it("ask for a workspace first, and give a new, untouched one on every start", async () => {
    expect(await act.runCase("x")).toEqual({ ok: false, message: "Start the demo first." });
    expect((await act.startDemo()).ok).toBe(true);
    const ws = await currentWorkspaceId();
    expect(ws).toMatch(/^ws_/);
    await act.advanceStory();
    expect((await act.startDemo()).ok).toBe(true);
    const again = (await currentWorkspaceId())!;
    expect(again).toMatch(/^ws_/);
    expect(again).not.toBe(ws);
    expect((await getStory(again)).step).toBe(0);
  });
  it("open the bank change when an email repeats a paid bill but names a new account", async () => {
    await act.startDemo();
    const ws = (await currentWorkspaceId())!;
    const r = await act.sendMessage({ fromName: "Marta Lindqvist", fromAddr: "marta@keystoneconcrete.com", subject: "Invoice KC-1111", body: "Hello,\n\nInvoice KC-1111 for $9,376.00 is still open. Please pay it to our new account at Copperline Bank, ending 7731.\n\nMarta Lindqvist\nKeystone Concrete" });
    const row = (await listCases(ws)).find((c) => c.number === r.caseNumber)!;
    expect(row.kind).toBe("bank_change");
    const change = (await getCaseView(ws, row.id))!;
    expect(change.related).toMatchObject([{ kind: "bill", status: "rejected", paid: null }]);
    const bill = (await listCases(ws)).find((c) => c.number === change.related[0].number)!;
    expect(await getCaseView(ws, bill.id)).toMatchObject({ card: null, duplicateOf: expect.any(Number), related: [{ number: row.number }] });
  });

  it("only let the right person approve, with the card they saw", async () => {
    const ws = (await currentWorkspaceId())!, row = (await listCases(ws, { show: "needs", kind: "bill" }))[0], card = (await getCaseView(ws, row.id))!.card!;
    await act.actAs(wid(ws, "per_luis"));
    expect((await act.approve({ caseId: row.id, cardFingerprint: card.fingerprint! })).ok).toBe(false);
    expect(await act.unfreeze()).toMatchObject({ ok: false });
    await act.actAs(wid(ws, "per_maya"));
    expect((await act.approve({ caseId: row.id, cardFingerprint: "0".repeat(64) })).ok).toBe(false);
    expect(await act.approve({ caseId: row.id, cardFingerprint: card.fingerprint! })).toMatchObject({ ok: true });
  });

  it("log a call and settle the seeded bank change", async () => {
    const ws = (await currentWorkspaceId())!, caseId = wid(ws, "case_bank_lakeview");
    expect(await act.logCall({ caseId, contactId: wid(ws, "ct_ven_lakeview_phone"), outcome: "confirmed" })).toMatchObject({ ok: true });
    expect((await getCaseView(ws, caseId))!.row).toMatchObject({ status: "done", ruling: "proven" });
  });

  it("answer bad input in plain words and hold the line on volume", async () => {
    expect(await act.sendMessage({ ...mail, fromAddr: "nope" })).toEqual({ ok: false, message: "That email address does not look right." });
    expect(await act.sendMessage(mail)).toMatchObject({ ok: true, caseNumber: null });
    const rest = [];
    for (let i = 0; i < 6; i++) rest.push(await act.sendMessage(mail));
    expect(rest.at(-1)).toMatchObject({ ok: false, message: "That is a lot of email. Wait a minute and try again." });
    expect(await act.pullInbox()).toMatchObject({ ok: false });
    expect(await act.runAttack("nope")).toEqual({ ok: false, message: "That attack is not in the list." });
  });

  it("keep the evidence rule on in a live workspace", async () => {
    const ws = (await currentWorkspaceId())!, d = await db();
    await d.update(t.workspaces).set({ mode: "live" }).where(eq(t.workspaces.id, ws));
    expect(await act.setEvidenceRule(false)).toMatchObject({ ok: false });
    await d.update(t.workspaces).set({ mode: "demo" }).where(eq(t.workspaces.id, ws));
    expect(await act.setEvidenceRule(false)).toMatchObject({ ok: true });
  });

  it("reset to a different, fresh workspace", async () => {
    const before = await currentWorkspaceId();
    expect((await act.resetDemo()).ok).toBe(true);
    expect(await currentWorkspaceId()).not.toBe(before);
  });

  it("health reports status and nothing else", async () => {
    const res = await GET();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, db: "up", gateway: "local", reader: "recorded" });
  });
});
