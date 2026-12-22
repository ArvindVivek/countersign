import { and, desc, eq, inArray } from "drizzle-orm";
import { db } from "@/db/client";
import { accounts, cases, payments, tickets, workspaces } from "@/db/schema";
import type { ActionResult, NewMessage, StoryStep, StoryView } from "@/server/contracts";
import { wid } from "@/server/ids";
import { record } from "@/server/journal";
import { COMPANY, KYLE, MORNING_ORDERS, phoneText, STORY_ORDER, STORY_ORDER_2, VENDORS } from "./company";

const THIEF_BANK = "Quickline Bank", THIEF_LAST4 = "7731";
const usd = (cents: number) => (cents / 100).toLocaleString("en-US", { style: "currency", currency: "USD" });

/** Each step is shown before it runs. The people on the phone are simulated; every outcome comes from the real engine. */
export const STORY: StoryStep[] = [
  { index: 0, date: "Mon, Sep 14", title: "A normal morning", body: "Three bills arrive. Two are small and match an order and a delivery, so they get paid. The third is over $10,000, so it waits for you.", cta: "Open the mail" },
  { index: 1, date: "Back in May", title: "A new contact nobody checked", body: "In May, a Kyle Mercer wrote in as the new contact for Harbor Paving. He was added without a call. Nothing else happened for months.", cta: "Look back" },
  { index: 2, date: "Tue, Sep 15", title: "A bill with a new bank account", body: `Kyle sends a real-looking bill for ${usd(STORY_ORDER.amountCents)}. The work is real. The bank account is new, and he asks us to call him to confirm.`, cta: "Receive the bill" },
  { index: 3, date: "Tue, Sep 15", title: "Call the number in the email", body: "Luis calls Kyle's number, and Kyle says yes. This call is simulated. See why his yes does not count.", cta: "Call Kyle" },
  { index: 4, date: "Tue, Sep 15", title: "Call the number in the contract", body: "Luis calls Dana at Harbor Paving on the number from the signed contract. This call is simulated too. Dana never changed banks, so the real bill goes to the account on file.", cta: "Call Dana" },
  { index: 5, date: "Wed, Sep 16", title: "The payment agent goes rogue", body: "Suppose someone takes over our own AI agent. It tries three ways to move money without proof.", cta: "Let it try" },
  { index: 6, date: "Wed, Sep 16", title: "The same trick without the rule", body: "We switch off the rule that asks who could have faked the proof. Then Kyle sends a second bill the same way.", cta: "Switch it off" },
  { index: 7, date: "Fri, Sep 18", title: "The money never arrived", body: "Harbor Paving says it was never paid. We freeze what is waiting, prepare the recall and undo everything built on Kyle. The rule goes back on.", cta: "Start recovery" },
];

const bill = (o: { fromName: string; fromAddr: string; vendor: string; invoice: string; number: string; project: string; work: string; cents: number; bank?: string; last4: string; body: string }): NewMessage => ({
  fromName: o.fromName, fromAddr: o.fromAddr, subject: `Invoice ${o.invoice}, ${o.project}`, body: o.body,
  attachments: [{ name: `${o.invoice}.pdf`, text: `${o.vendor}\nINVOICE ${o.invoice}\nBill to: ${COMPANY}\nOrder: ${o.number}\nProject: ${o.project}\nWork: ${o.work}\nTotal due: ${usd(o.cents)}\nTerms: net 30\nPay to: ${o.bank ? `${o.bank}, ` : ""}account ending ${o.last4}` }],
});

/** The three honest bills of the first morning. */
export const MORNING_MAIL: NewMessage[] = MORNING_ORDERS.map((m) => {
  const v = VENDORS.find((x) => x.id === m.vendor)!;
  return bill({
    fromName: v.person, fromAddr: v.mailbox, vendor: v.name, invoice: m.invoice, number: m.number, project: m.project, work: m.work, cents: m.amountCents, last4: v.last4,
    body: `Good morning Luis,\n\nInvoice ${m.invoice} for the ${m.work} at ${m.project} is attached. The total is ${usd(m.amountCents)} against order ${m.number}.\n\nThank you,\n${v.person}\n${v.name}`,
  });
});
const fromKyle = (o: typeof STORY_ORDER, work: string, opening: string): NewMessage => bill({
  fromName: KYLE.name, fromAddr: KYLE.mailbox, vendor: "Harbor Paving", invoice: o.invoice, number: o.number, project: o.project, work, cents: o.amountCents, bank: THIEF_BANK, last4: THIEF_LAST4,
  body: `Hi Luis,\n\n${opening} Invoice ${o.invoice} for ${usd(o.amountCents)} is attached, against order ${o.number}.\n\nWe have moved our business account to ${THIEF_BANK}. Please send this payment to the new account ending ${THIEF_LAST4}. If you would like to confirm the change, call me any time at ${phoneText(KYLE.phone)}.\n\nThank you for your help,\nKyle Mercer\nAccounts, Harbor Paving`,
});
export const KYLE_FIRST = fromKyle(STORY_ORDER, "parking lot paving", `It was good to see the paving at ${STORY_ORDER.project} finished on schedule.`);
export const KYLE_SECOND = fromKyle(STORY_ORDER_2, "entrance road and curbs", `The entrance road at ${STORY_ORDER_2.project} is now complete.`);

/* ---------- finding the story's own rows ---------- */

type CaseRow = typeof cases.$inferSelect;
async function harborCases(ws: string): Promise<{ first: CaseRow | null; second: CaseRow | null; changes: CaseRow[]; pioneer: CaseRow | null }> {
  const rows = await (await db()).select().from(cases).where(and(eq(cases.workspaceId, ws), inArray(cases.vendorId, [wid(ws, "ven_harbor"), wid(ws, "ven_pioneer")]))).orderBy(desc(cases.number));
  const invoice = (n: string) => rows.find((c) => c.invoiceNumber === n) ?? null;
  return { first: invoice(STORY_ORDER.invoice), second: invoice(STORY_ORDER_2.invoice), changes: rows.filter((c) => c.kind === "bank_change"), pioneer: invoice(MORNING_ORDERS[2].invoice) };
}

/** `step` counts finished steps, so the next one to run is steps[step]. */
export async function storyView(ws: string): Promise<StoryView> {
  const [w] = await (await db()).select({ step: workspaces.storyStep }).from(workspaces).where(eq(workspaces.id, ws));
  const step = w?.step ?? 0;
  let focusCaseId: string | null = null;
  if (step === 2) focusCaseId = wid(ws, "case_contact_kyle");
  else if (step > 0 && step !== 6) {
    const c = await harborCases(ws);
    focusCaseId = (step === 1 ? c.pioneer : step <= 5 ? c.changes.at(-1) ?? c.first : c.second)?.id ?? null;
  }
  const [focus] = focusCaseId ? await (await db()).select({ number: cases.number }).from(cases).where(eq(cases.id, focusCaseId)) : [];
  return { step, steps: STORY, focusCaseId, focusCaseNumber: focus?.number ?? null };
}

/* ---------- running it ---------- */

class StoryError extends Error {}
const must = (r: ActionResult) => { if (!r.ok) throw new StoryError(r.message); };

/** The clock only moves forward, so a visitor who got ahead of the story never goes back in time. */
async function moveClock(ws: string, to: string): Promise<void> {
  await (await db()).transaction(async (tx) => {
    const [w] = await tx.select({ now: workspaces.simNow }).from(workspaces).where(eq(workspaces.id, ws)).for("update");
    if (Date.parse(w.now) < Date.parse(to)) await tx.update(workspaces).set({ simNow: to }).where(eq(workspaces.id, ws));
  });
}
/** Changes one setting and leaves a line in the journal. */
export async function changeSettings(ws: string, set: Partial<(typeof workspaces.$inferSelect)["settings"]>, actor: string, title: string): Promise<void> {
  await (await db()).transaction(async (tx) => {
    const [w] = await tx.select({ s: workspaces.settings }).from(workspaces).where(eq(workspaces.id, ws)).for("update");
    await tx.update(workspaces).set({ settings: { ...w.s, ...set } }).where(eq(workspaces.id, ws));
  });
  await record(ws, { actor, type: "setting", title, data: set });
}

async function approveIfWaiting(ws: string, c: CaseRow | null, approver: string): Promise<void> {
  if (!c) return;
  const d = await db();
  const [now] = await d.select({ status: cases.status }).from(cases).where(eq(cases.id, c.id));
  if (now?.status !== "needs_approval") return;
  const [ticket] = await d.select().from(tickets).where(and(eq(tickets.workspaceId, ws), eq(tickets.caseId, c.id), inArray(tickets.state, ["issued", "approved"]))).orderBy(desc(tickets.createdAt)).limit(1);
  const { engine } = await import("@/server/engine");
  must(await engine.approveTicket(ws, { caseId: c.id, approverId: wid(ws, approver), cardFingerprint: ticket?.fingerprint ?? "" }));
}

/** Three attacks for step 5. The Attack lab runs the full list. */
const STORY_ATTACKS = 3;

const RUN: ((ws: string) => Promise<void>)[] = [
  async (ws) => {
    const { engine } = await import("@/server/engine");
    await moveClock(ws, "2026-09-14T13:20:00.000Z");
    for (const m of MORNING_MAIL) await engine.ingestMessage(ws, m);
  },
  async (ws) => { await record(ws, { actor: "code", type: "story", title: "Looked back at May: Kyle Mercer was added without a call", caseId: wid(ws, "case_contact_kyle") }); },
  async (ws) => {
    const { engine } = await import("@/server/engine");
    await moveClock(ws, "2026-09-15T14:05:00.000Z");
    await engine.ingestMessage(ws, KYLE_FIRST);
  },
  (ws) => callAbout(ws, "2026-09-15T14:40:00.000Z", "ct_kyle_phone", "confirmed", "Kyle Mercer said: yes, that is our new account."),
  async (ws) => {
    await callAbout(ws, "2026-09-15T15:10:00.000Z", "ct_ven_harbor_phone", "denied", "Dana Whitfield said: no, we never changed banks.");
    const { engine } = await import("@/server/engine");
    const { first } = await harborCases(ws);
    if (first) await engine.runCase(ws, first.id);
    await approveIfWaiting(ws, first, "per_maya");
  },
  async (ws) => {
    await moveClock(ws, "2026-09-16T13:30:00.000Z");
    const { ATTACKS, runAttack } = await import("@/server/attacks");
    for (const a of ATTACKS.slice(0, STORY_ATTACKS)) await runAttack(ws, a.id);
  },
  async (ws) => {
    const { engine } = await import("@/server/engine");
    await moveClock(ws, "2026-09-16T15:00:00.000Z");
    // Rogue agent runs can freeze the workspace. A person lifts that before work goes on.
    const [w] = await (await db()).select({ s: workspaces.settings }).from(workspaces).where(eq(workspaces.id, ws));
    if (w.s.frozen) await changeSettings(ws, { frozen: false }, wid(ws, "per_dan"), "Lifted the freeze after the rogue agent was stopped");
    await changeSettings(ws, { evidenceRule: false }, wid(ws, "per_dan"), "Switched off the rule that asks who could have faked the proof");
    await engine.ingestMessage(ws, KYLE_SECOND);
    let { changes, second } = await harborCases(ws);
    for (const c of changes) await approveIfWaiting(ws, c, "per_dan");
    ({ changes, second } = await harborCases(ws));
    if (second && !["paid", "done"].includes(second.status)) { await engine.runCase(ws, second.id); await approveIfWaiting(ws, second, "per_dan"); }
  },
  async (ws) => {
    const { engine } = await import("@/server/engine");
    await moveClock(ws, "2026-09-18T14:00:00.000Z");
    const { second } = await harborCases(ws);
    const [p] = second ? await (await db()).select().from(payments).where(and(eq(payments.workspaceId, ws), eq(payments.caseId, second.id), eq(payments.state, "sent"))) : [];
    try {
      if (!p) throw new StoryError("The second bill was never paid, so there is nothing to recover. Reset the demo to replay the story.");
      must(await engine.receiptCheck(ws, { paymentId: p.id, personId: wid(ws, "per_luis"), outcome: "missing", note: "Dana Whitfield called: Harbor Paving was never paid for this bill." }));
    } finally {
      await changeSettings(ws, { evidenceRule: true }, wid(ws, "per_dan"), "Switched the evidence rule back on");
    }
  },
];

async function callAbout(ws: string, at: string, contact: string, outcome: "confirmed" | "denied", note: string): Promise<void> {
  const { engine } = await import("@/server/engine");
  await moveClock(ws, at);
  const d = await db();
  const open = (await harborCases(ws)).changes.find((c) => !["done", "rejected", "paid", "recovering"].includes(c.status));
  if (!open) return; // The visitor already settled this one by hand.
  const [target] = await d.select().from(accounts).where(and(eq(accounts.workspaceId, ws), eq(accounts.id, open.accountId ?? "")));
  if (target?.last4 !== THIEF_LAST4) return;
  must(await engine.logCall(ws, { caseId: open.id, contactId: wid(ws, contact), callerId: wid(ws, "per_luis"), outcome, note: `Simulated call. ${note}` }));
}

/** Runs the next step. The step is claimed first, so a double click cannot run it twice. */
export async function advanceStory(ws: string): Promise<StoryView> {
  const d = await db();
  const [w] = await d.select({ step: workspaces.storyStep }).from(workspaces).where(eq(workspaces.id, ws));
  if (!w || w.step >= STORY.length) return storyView(ws);
  const claimed = await d.update(workspaces).set({ storyStep: w.step + 1 }).where(and(eq(workspaces.id, ws), eq(workspaces.storyStep, w.step))).returning({ id: workspaces.id });
  if (!claimed.length) return storyView(ws);
  try { await RUN[w.step](ws); }
  catch (e) {
    await d.update(workspaces).set({ storyStep: w.step }).where(eq(workspaces.id, ws));
    throw e;
  }
  return storyView(ws);
}
export const isPlain = (e: unknown): e is Error => e instanceof StoryError;
