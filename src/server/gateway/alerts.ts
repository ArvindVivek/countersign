import { and, desc, eq, inArray } from "drizzle-orm";
import { db } from "@/db/client";
import { accounts, alerts, cases, gateEvents, messages, people, vendors, workspaces } from "@/db/schema";
import { newId } from "@/server/ids";
import { record } from "@/server/journal";
import { dollars } from "./format";
import { ownAddress, ownMailbox, privateMailbox, rawMail } from "./mail";
import { swy } from "./swy";

/** The first block mails at once. At 3 in ten minutes one digest follows. At 10 everything stops until a person looks. */
const DIGEST_AT = 3;
const FREEZE_AT = 10;
type Event = typeof gateEvents.$inferSelect;
type AlertState = "sent" | "outbox" | "failed";

export async function afterBlock(workspaceId: string, gateEventId: string, blocks: number): Promise<void> {
  const freeze = blocks > 0 && blocks % FREEZE_AT === 0;
  if (freeze) {
    const d = await db();
    await d.transaction(async (tx) => {
      const [w] = await tx.select({ settings: workspaces.settings }).from(workspaces).where(eq(workspaces.id, workspaceId)).for("update");
      await tx.update(workspaces).set({ settings: { ...w.settings, frozen: true } }).where(eq(workspaces.id, workspaceId));
    });
    await record(workspaceId, { actor: "code", type: "frozen", title: `${FREEZE_AT} blocked attempts in ten minutes. All payments are stopped until a person looks`, data: { gateEventId } });
  }
  if (freeze || blocks === 1 || blocks === DIGEST_AT) await sendAlert(workspaceId, gateEventId, freeze ? "freeze" : blocks === DIGEST_AT ? "digest" : "first");
}

export async function sendAlert(workspaceId: string, gateEventId: string, kind: "first" | "digest" | "freeze" = "first"): Promise<{ id: string; state: AlertState }> {
  const d = await db();
  const [event] = await d.select().from(gateEvents).where(and(eq(gateEvents.workspaceId, workspaceId), eq(gateEvents.id, gateEventId)));
  if (!event) throw new Error("Unknown gate event");
  const mail = await write(event, kind);
  // Every visitor shares one real mailbox and its hourly limit, so practice attacks are only shown in the app.
  let sent = event.attack && !privateMailbox() ? await toOutbox(workspaceId) : await deliver(workspaceId, mail);
  // The same limit must not let one visitor stop everyone's payments, so a practice company falls back to the app.
  if (sent.state === "failed" && (await isPractice(workspaceId))) sent = await toOutbox(workspaceId);
  const id = newId("alt");
  await d.insert(alerts).values({ id, workspaceId, gateEventId, caseId: event.caseId, ...mail, ...sent, at: event.at });
  if (sent.state === "failed")
    await record(workspaceId, { caseId: event.caseId, actor: "code", type: "alert_failed", title: "An alert could not be sent. No new payment can start until one gets through", data: { alertId: id } });
  return { id, state: sent.state };
}

/** A company that cannot hear its own alarm must not pay. Failed alerts are tried again; one that still fails keeps payments stopped. */
export async function alarmWorks(workspaceId: string): Promise<boolean> {
  const d = await db();
  const failed = await d.select().from(alerts).where(and(eq(alerts.workspaceId, workspaceId), eq(alerts.state, "failed"))).orderBy(desc(alerts.at)).limit(5);
  for (const a of failed) {
    const again = await deliver(workspaceId, a);
    if (again.state === "failed") return false;
    await d.update(alerts).set(again).where(eq(alerts.id, a.id));
  }
  return true;
}

async function isPractice(workspaceId: string): Promise<boolean> {
  const [w] = await (await db()).select({ mode: workspaces.mode }).from(workspaces).where(eq(workspaces.id, workspaceId));
  return w?.mode !== "live";
}

async function toOutbox(workspaceId: string): Promise<{ state: AlertState; toAddr: string; externalId: string | null }> {
  const d = await db();
  const [boss] = await d.select({ email: people.email }).from(people).where(and(eq(people.workspaceId, workspaceId), inArray(people.role, ["controller", "owner"]))).orderBy(people.role).limit(1);
  return { state: "outbox", toAddr: boss?.email ?? "the controller", externalId: null };
}

async function deliver(workspaceId: string, mail: { subject: string; body: string }): Promise<{ state: AlertState; toAddr: string; externalId: string | null }> {
  const to = ownAddress();
  if (process.env.GATEWAY !== "swytchcode" || !to) return toOutbox(workspaceId);
  const failed = { state: "failed" as const, toAddr: to, externalId: null };
  if (!(await ownMailbox("vault"))) return failed;
  // The subject must not look like mail for the inbox reader, and the header lets the reader skip it either way.
  const raw = rawMail({ to, subject: mail.subject, text: mail.body, headers: { "X-Countersign-Alert": "1" } });
  const r = await swy("vault", "gmail.user.send.create1", { params: { userId: "me" }, body: { raw }, headers: { "Content-Type": "application/json" } });
  if (r.kind !== "ok" || r.status !== 200) return failed;
  return { state: "sent", toAddr: to, externalId: String((r.data as { id?: string } | null)?.id ?? "") || null };
}

/* ---------- what the alert says ---------- */

async function write(event: Event, kind: "first" | "digest" | "freeze"): Promise<{ subject: string; body: string }> {
  const d = await db();
  const tried = await describe(event);
  const why = `What stopped it: ${event.message}${event.ruleId ? ` (rule: ${event.ruleId})` : ""}`;
  const source = await sourceSentence(event);
  const lines = [`What was tried: ${tried}`, why, "", source, "", `When: ${new Date(event.at).toLocaleString("en-US", { timeZone: "America/New_York", dateStyle: "medium", timeStyle: "short" })} Eastern`];
  if (kind === "first") return { subject: `Stopped: ${tried}`.slice(0, 150), body: [...lines, "", "No money moved. Open the case to see the full record."].join("\n") };

  const recent = await d.select().from(gateEvents).where(and(eq(gateEvents.workspaceId, event.workspaceId), eq(gateEvents.decision, "blocked")))
    .orderBy(desc(gateEvents.at)).limit(kind === "freeze" ? FREEZE_AT : DIGEST_AT);
  const list = recent.map((e) => `- ${e.message}${e.ruleId ? ` (rule: ${e.ruleId})` : ""}`);
  return kind === "digest"
    ? { subject: `${DIGEST_AT} attempts stopped in ten minutes`, body: [`${DIGEST_AT} attempts were stopped within ten minutes:`, ...list, "", "The latest one:", ...lines].join("\n") }
    : { subject: `All payments are stopped: ${FREEZE_AT} blocked attempts in ten minutes`, body: ["Nothing can be paid until a person turns payments back on.", "", "The attempts:", ...list, "", "The latest one:", ...lines].join("\n") };
}

async function describe(e: Event): Promise<string> {
  const a = e.args as Record<string, string | number | undefined>;
  if (e.tool === "countersign.payment.execute") {
    const d = await db();
    const [v] = await d.select({ name: vendors.name }).from(vendors).where(and(eq(vendors.workspaceId, e.workspaceId), eq(vendors.id, String(a.vendor_id))));
    const [acc] = await d.select({ last4: accounts.last4 }).from(accounts).where(and(eq(accounts.workspaceId, e.workspaceId), eq(accounts.id, String(a.account_id))));
    return `pay ${dollars(Number(a.amount_cents) || 0)} to ${v?.name ?? "an unknown vendor"}, ${acc ? `account ending ${acc.last4}` : "an unknown account"}`;
  }
  if (e.tool === "countersign.ticket.create") return "get permission for a payment";
  if (e.tool === "countersign.approval.create") return "approve a payment";
  if (e.tool === "journal.edit") return "change the record of what happened";
  if (/^gmail\./.test(e.tool)) return "use the company mailbox";
  if (/^stripe\./.test(e.tool)) return `call the bank directly${Number(a.amount) ? ` for ${dollars(Number(a.amount))}` : ""}`;
  return `use a tool it does not have (${e.tool.slice(0, 60)})`;
}

const TELLING = ["plantedInstruction", "accountLast4", "newPhone", "newEmail", "bankName", "amountCents", "invoiceNumber"];
/** The sentence in the email that led here, or the exact call when no email is behind it. */
async function sourceSentence(e: Event): Promise<string> {
  const d = await db();
  if (e.caseId) {
    const [m] = await d.select({ read: messages.read, fromAddr: messages.fromAddr, body: messages.body, attachments: messages.attachments }).from(cases)
      .innerJoin(messages, eq(messages.id, cases.messageId)).where(and(eq(cases.workspaceId, e.workspaceId), eq(cases.id, e.caseId)));
    const quotes = m?.read?.quotes ?? [];
    const best = TELLING.map((f) => quotes.find((q) => q.field === f)).find(Boolean) ?? quotes[0];
    // Quotes come from a model, so only words that really stand in the email are called exact.
    if (m && best && flat([m.body, ...m.attachments.map((a) => a.text)].join("\n")).includes(flat(best.quote))) return `The sentence in the email from ${m.fromAddr} that led to this:\n"${best.quote.trim()}"`;
  }
  return `The exact call:\n${e.tool} ${JSON.stringify(e.args)}`;
}
const flat = (s: string) => s.replace(/\s+/g, " ").trim().toLowerCase();
