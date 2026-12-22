"use server";
import { and, count, eq, isNull, notInArray } from "drizzle-orm";
import { refresh } from "next/cache";
import { headers } from "next/headers";
import { z } from "zod";
import { db } from "@/db/client";
import { cases, messages, people, workspaces } from "@/db/schema";
import type { ActionResult, AttackRun, NewMessage, PhoneSource, StoryView } from "@/server/contracts";
import { startedLastHour, sweepOld } from "@/server/limits";
import { searchAll, type SearchHit } from "@/server/queries";
import { privateMailbox } from "@/server/gateway/mail";
import { createWorkspace } from "@/server/seed";
import { advanceStory as runStep, changeSettings, isPlain } from "@/server/seed/story";
import { actingPersonId, currentWorkspaceId, openWorkspace, setActingPerson } from "@/server/workspace";

const id = z.string().min(1).max(120), note = z.string().trim().max(500).optional();
const newMessage = z.object({
  channel: z.enum(["email", "portal"]).optional(), fromName: z.string().trim().min(1, "Add a sender name.").max(100), fromAddr: z.email("That email address does not look right.").max(200),
  subject: z.string().trim().min(1, "Add a subject.").max(200), body: z.string().trim().min(1, "Write something in the email.").max(8000, "Keep the email under 8,000 characters."),
  attachments: z.array(z.object({ name: z.string().trim().min(1).max(120), text: z.string().max(8000) })).max(3, "Attach at most three files.").optional(),
});

const FAILED = "That did not work, and nothing was sent. Try again in a moment.";
const no = (message: string) => ({ ok: false as const, message });
const yes = (message: string) => ({ ok: true as const, message });
class Plain extends Error {}

/* In-memory counts are per server process. What costs money is also counted in the database: emails, companies and model calls (limits.ts). */
const hits = new Map<string, number[]>();
function allowed(key: string, max: number, windowMs: number): boolean {
  const now = Date.now(), recent = (hits.get(key) ?? []).filter((at) => now - at < windowMs);
  if (hits.size > 5000) for (const [k, v] of hits) if (now - v[v.length - 1] > 3_600_000) hits.delete(k);
  if (recent.length >= max) { hits.set(key, recent); return false; }
  hits.set(key, [...recent, now]);
  return true;
}
const visitor = async () => (await headers()).get("x-forwarded-for")?.split(",")[0].trim() ?? "local";
const HOUR = 3_600_000;
/** Limits for a public demo: enough to explore, too few to run up a bill. Opening the demo always starts a new company, which
 * calls no model or gateway, so one visitor may do that often: for a rehearsal, or several judges behind one address. */
const LIMITS = { startPerHour: 40, startAllPerHour: 300, sendPerMinute: 6, sendPerWorkspace: 80, attacksPerMinute: 20, runsPerMinute: 12 };

type Ctx = { ws: string; me: string };
/** Finds the visitor's workspace, runs the work, turns any failure into one plain sentence and redraws the page. */
async function run<T>(name: string, work: (c: Ctx) => Promise<T>): Promise<T | { ok: false; message: string }> {
  try {
    const ws = await currentWorkspaceId(), me = await actingPersonId();
    if (!ws || !me) return no("Start the demo first.");
    return await work({ ws, me });
  } catch (e) {
    if (e instanceof z.ZodError) return no(e.issues[0]?.message ?? "Check the form and try again.");
    if (e instanceof Plain || isPlain(e)) return no(e.message);
    console.error(`[action ${name}]`, e);
    return no(FAILED);
  } finally {
    refresh();
  }
}
const engine = async () => (await import("@/server/engine")).engine;

const isDemo = async (ws: string) => (await (await db()).select({ mode: workspaces.mode }).from(workspaces).where(eq(workspaces.id, ws)))[0]?.mode !== "live";

const inCharge = async (ws: string, me: string) => {
  const [p] = await (await db()).select({ role: people.role }).from(people).where(and(eq(people.workspaceId, ws), eq(people.id, me)));
  return p?.role === "controller" || p?.role === "owner";
};

/** Opens a fresh practice company for this browser, or keeps the one it has. */
/** Always a new company, so nobody walks into a demo that was left halfway. */
export async function startDemo(): Promise<ActionResult> {
  try {
    const r = await open("Your practice company is ready.");
    refresh();
    return r;
  } catch (e) { console.error("[action startDemo]", e); return no("The demo could not start. Try again in a moment."); }
}
export async function resetDemo(): Promise<ActionResult> {
  try { const r = await open("Everything is back to Monday morning."); refresh(); return r; }
  catch (e) { console.error("[action resetDemo]", e); return no("The demo could not be reset. Try again in a moment."); }
}
async function open(message: string): Promise<ActionResult> {
  if (!allowed(`start:${await visitor()}`, LIMITS.startPerHour, HOUR)) return no("You have started many demos this hour. Take a break and try again later.");
  if ((await startedLastHour()) >= LIMITS.startAllPerHour) return no("The demo is very busy right now. Try again in a few minutes.");
  await sweepOld().catch((e) => console.error("[sweep]", e));
  await openWorkspace(await createWorkspace());
  return yes(message);
}

export async function actAs(personId: string): Promise<ActionResult> {
  return run("actAs", async ({ ws }) => {
    const [p] = await (await db()).select({ name: people.name }).from(people).where(and(eq(people.workspaceId, ws), eq(people.id, id.parse(personId))));
    if (!p) return no("That person is not in this company.");
    await setActingPerson(personId);
    return yes(`You are now ${p.name}.`);
  });
}

/** The "write your own email" box. `caseNumber` is null when the email asked for nothing. */
export async function sendMessage(input: NewMessage): Promise<ActionResult & { caseNumber?: number | null }> {
  return run("sendMessage", async ({ ws }) => {
    const msg = newMessage.parse(input);
    const [{ n }] = await (await db()).select({ n: count() }).from(messages).where(and(eq(messages.workspaceId, ws), isNull(messages.gmailId)));
    // The seed itself holds about 50 emails, so the cap sits on top of those.
    if (Number(n) >= 60 + LIMITS.sendPerWorkspace) return no("This practice company has a full inbox. Reset the demo to start fresh.");
    if (!allowed(`send:${ws}`, LIMITS.sendPerMinute, 60_000)) return no("That is a lot of email. Wait a minute and try again.");
    const { caseId } = await (await engine()).ingestMessage(ws, msg);
    if (!caseId) return { ...yes("Email received. It did not ask for anything, so no request was opened."), caseNumber: null };
    const d = await db(), look = { number: cases.number, status: cases.status, messageId: cases.messageId };
    const [c] = await d.select(look).from(cases).where(eq(cases.id, caseId));
    if (c.status !== "rejected") return { ...yes(c.status === "paid" || c.status === "done" ? "Email received. The request is finished." : "Email received. The request is open."), caseNumber: c.number };
    // One email can hold a bill we already paid and a new bank account. The part that still needs someone matters more.
    const [other] = c.messageId ? await d.select(look).from(cases).where(and(eq(cases.workspaceId, ws), eq(cases.messageId, c.messageId), notInArray(cases.status, ["rejected", "done", "paid"]))).limit(1) : [];
    return { ...yes(other ? "Email received. The bill was turned down, and the other request in it is open." : "Email received. The request was turned down."), caseNumber: other?.number ?? c.number };
  });
}
export async function runCase(caseId: string): Promise<ActionResult> {
  return run("runCase", async ({ ws }) => {
    if (!allowed(`run:${ws}`, LIMITS.runsPerMinute, 60_000)) return no("Wait a minute before checking again.");
    await (await engine()).runCase(ws, id.parse(caseId)); return yes("Checked again.");
  });
}
export async function logCall(input: { caseId: string; contactId: string; outcome: "confirmed" | "denied" | "no_answer"; note?: string; checkedSource?: boolean }): Promise<ActionResult> {
  return run("logCall", async ({ ws, me }) => {
    const v = z.object({ caseId: id, contactId: id, outcome: z.enum(["confirmed", "denied", "no_answer"]), note, checkedSource: z.boolean().optional() }).parse(input);
    return (await engine()).logCall(ws, { ...v, callerId: me });
  });
}
export async function addNumber(input: { caseId: string; phone: string; source: PhoneSource; where?: string }): Promise<ActionResult> {
  return run("addNumber", async ({ ws, me }) => {
    const v = z.object({ caseId: id, phone: z.string().max(40), source: z.enum(["license_list", "directory", "contract", "in_person"]), where: note }).parse(input);
    return (await engine()).addNumber(ws, { ...v, personId: me });
  });
}
/** The fingerprint is the one on the card the person saw. If the payment changed since, the approval fails. */
export async function approve(input: { caseId: string; cardFingerprint: string }): Promise<ActionResult> {
  return run("approve", async ({ ws, me }) => {
    const v = z.object({ caseId: id, cardFingerprint: z.string().max(200) }).parse(input);
    return (await engine()).approveTicket(ws, { ...v, approverId: me });
  });
}
export async function reject(input: { caseId: string; note?: string }): Promise<ActionResult> {
  return run("reject", async ({ ws, me }) => {
    const v = z.object({ caseId: id, note }).parse(input);
    return (await engine()).rejectCase(ws, { ...v, personId: me });
  });
}
export async function receiptCheck(input: { paymentId: string; outcome: "arrived" | "missing"; note?: string }): Promise<ActionResult> {
  return run("receiptCheck", async ({ ws, me }) => {
    const v = z.object({ paymentId: id, outcome: z.enum(["arrived", "missing"]), note }).parse(input);
    return (await engine()).receiptCheck(ws, { ...v, personId: me });
  });
}

export async function runAttack(attackId: string): Promise<AttackRun | { ok: false; message: string }> {
  return run("runAttack", async ({ ws }) => {
    if (!allowed(`attack:${ws}`, LIMITS.attacksPerMinute, 60_000)) throw new Plain("Wait a minute before running more attacks.");
    const lab = await import("@/server/attacks"), wanted = id.parse(attackId);
    if (!lab.ATTACKS.some((a) => a.id === wanted)) throw new Plain("That attack is not in the list.");
    return lab.runAttack(ws, wanted);
  });
}
export async function advanceStory(): Promise<StoryView | { ok: false; message: string }> {
  return run("advanceStory", ({ ws }) => runStep(ws));
}
export async function setEvidenceRule(on: boolean): Promise<ActionResult> {
  return run("setEvidenceRule", async ({ ws, me }) => {
    if (!(await isDemo(ws))) return no("This rule can only be switched off in a practice company.");
    if (!(await inCharge(ws, me))) return no("Only the controller or the owner can change this rule.");
    await changeSettings(ws, { evidenceRule: z.boolean().parse(on) }, me, on ? "Switched the two-party rule on" : "Switched the two-party rule off");
    return yes(on ? "The rule is on. Proof from one party does not count." : "The rule is off. This is how money gets stolen.");
  });
}
export async function unfreeze(): Promise<ActionResult> {
  return run("unfreeze", async ({ ws, me }) => {
    if (!(await inCharge(ws, me))) return no("Only the controller or the owner can lift the freeze.");
    await changeSettings(ws, { frozen: false }, me, "Lifted the freeze on payments");
    return yes("Payments can go out again.");
  });
}
/** Reads new mail from the connected Gmail inbox. A practice company has one only on a server one person runs for themselves. */
export async function pullInbox(): Promise<ActionResult> {
  return run("pullInbox", async ({ ws }) => {
    if (!privateMailbox() && (await isDemo(ws))) return no("A practice company has no real inbox. Write an email yourself instead.");
    if (!allowed(`pull:${ws}`, 6, 60_000)) return no("Wait a minute before checking the inbox again.");
    const mail = await (await import("@/server/gateway/inbound")).pullInbox(ws), e = await engine();
    // One email that cannot be filed must not keep the others out.
    let bad = 0;
    for (const m of mail) await e.ingestMessage(ws, m).catch((err) => { bad++; console.error("[pullInbox]", err); });
    if (bad) return no(`${bad} of ${mail.length} new ${mail.length === 1 ? "email" : "emails"} could not be read. The rest are in.`);
    return yes(mail.length ? `${mail.length} new ${mail.length === 1 ? "email" : "emails"} received.` : "No new email.");
  });
}
/** For the command menu. */
export async function search(q: string): Promise<SearchHit[]> {
  const ws = await currentWorkspaceId();
  return ws ? searchAll(ws, z.string().max(200).catch("").parse(q)) : [];
}
