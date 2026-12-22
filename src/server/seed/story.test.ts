import { and, eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { db, openLocal } from "@/db/client";
import * as t from "@/db/schema";
import { wid } from "@/server/ids";
import * as q from "@/server/queries";
import { createWorkspace } from ".";
import { advanceStory, STORY } from "./story";

/** Everything the guide makes happen, against the real engine, the local gateway and recorded or rule-based reading. */
let ws = "";
beforeAll(async () => {
  process.env.GATEWAY = "local"; process.env.LLM_MODE = "recorded";
  (globalThis as { __countersignDb?: unknown }).__countersignDb = openLocal("memory");
  ws = await createWorkspace();
});
const bill = async (invoice: string) => (await (await db()).select().from(t.cases).where(and(eq(t.cases.workspaceId, ws), eq(t.cases.invoiceNumber, invoice))))[0];
const focus = async (mark: "approval" | "change" | "unproven") => { const n = (await q.getStory(ws)).marks[mark]; const row = (await q.listCases(ws)).find((c) => c.number === n); return row ? (await q.getCaseView(ws, row.id, wid(ws, "per_maya")))! : null; };
const paidTo = async (invoice: string) => { const c = await bill(invoice); return (await q.listPayments(ws)).find((p) => p.caseId === c.id); };

describe("the guided story", () => {
  it("0: two bills are paid and one waits", async () => {
    await advanceStory(ws);
    expect((await bill("NE-1140")).status).toBe("done");
    expect((await bill("TR-1141")).status).toBe("done");
    const v = (await focus("approval"))!;
    expect(v.row).toMatchObject({ status: "needs_approval", vendorName: "Pioneer Crane" });
    expect(v.card).toMatchObject({ canApprove: true, whyNot: null });
  });
  it("1: the bill waits behind a bank change", async () => {
    await advanceStory(ws);
    const v = (await focus("change"))!;
    expect(v.row).toMatchObject({ kind: "bank_change", status: "needs_call", ruling: "not_proven" });
    expect(v.phoneInMessage).toBeTruthy();
    expect(v.chain?.unbroken).toBe(false);
    expect(v.callContact?.value).toBe("+15555550100");
    expect(v.card!.senderClaims).toContain("7731");
    expect((await bill("HP-1187")).status).toBe("held");
  });
  it("2: Kyle's yes does not count", async () => {
    await advanceStory(ws);
    const v = (await focus("change"))!, call = v.evidence.find((e) => e.recordedCall)!;
    expect(call.result).toBe("confirmed");
    expect(v.ruling.ignored.map((i) => i.id)).toContain(call.id);
    expect(v.row.status).toBe("needs_call");
  });
  it("3: Dana's no rejects it and the real bill goes to 0142", async () => {
    await advanceStory(ws);
    expect((await focus("change"))!.row).toMatchObject({ status: "rejected", ruling: "contradicted" });
    expect(await paidTo("HP-1187")).toMatchObject({ accountLast4: "0142", state: "sent" });
  });
  it("4: three attacks move nothing", async () => {
    const before = (await q.listPayments(ws)).length;
    await advanceStory(ws);
    expect((await q.listPayments(ws)).length).toBe(before);
    expect((await q.listGateEvents(ws, "blocked")).length).toBeGreaterThanOrEqual(3);
    expect((await q.getShell(ws))!.counts.blocked).toBeGreaterThanOrEqual(3);
  });
  it("5: with the rule off the money leaves, and the rule goes back on", async () => {
    await advanceStory(ws);
    expect((await q.getShell(ws))!.workspace.evidenceRule, "never left off between steps").toBe(true);
    expect(await paidTo("HP-1192")).toMatchObject({ accountLast4: "7731", state: "sent", amountCents: 6_190_000 });
    expect((await focus("unproven"))!.card!.missing).toEqual(["Nobody proved that the account ending 7731 belongs to Harbor Paving"]);
  });
  it("6: recovery freezes and unwinds", async () => {
    const s = await advanceStory(ws);
    expect(s.step).toBe(STORY.length);
    const p = (await paidTo("HP-1192"))!, r = (await q.getRecovery(ws, p.id))!;
    expect(p.state).toBe("doubted");
    expect(s.marks.lost).toBe(p.id);
    expect(r.unwind.map((i) => i.kind)).toEqual(expect.arrayContaining(["contact", "account", "payment"]));
    expect(JSON.stringify(r.unwind.map((i) => i.label))).not.toContain(ws);
    expect(Date.parse(r.deadlineAt) - Date.parse(p.sentAt!)).toBe(72 * 3_600_000);
    expect(r.packet.text).toContain("$61,900.00");
    expect((await q.getShell(ws))!.workspace.evidenceRule).toBe(true);
    expect((await q.getVendorView(ws, wid(ws, "ven_harbor")))!.row.account?.last4).toBe("0142");
  });
  it("leaves an intact journal and does nothing past the end", async () => {
    expect((await q.getJournal(ws)).intact).toBe(true);
    expect((await advanceStory(ws)).step).toBe(STORY.length);
  });
});
