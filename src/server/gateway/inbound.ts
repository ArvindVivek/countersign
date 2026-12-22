import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db/client";
import { messages, workspaces } from "@/db/schema";
import type { NewMessage } from "@/server/contracts";
import { finish } from "./events";
import { ownMailbox, rawMail } from "./mail";
import { swy, type SwyInput } from "./swy";

const PREFIX = /^\s*\[?countersign\]?\s*[:\-]\s*/i;
const LABEL = "Countersign";
const PER_PULL = 10;
interface Part { mimeType?: string; filename?: string; body?: { data?: string }; parts?: Part[]; headers?: { name: string; value: string }[] }
interface GmailMessage { id: string; labelIds?: string[]; internalDate?: string; payload?: Part }

/** Our server reads the inbox, not the AI. The agent's project has no mail tool, so an email can never use it to reach the mailbox. */
async function read<T>(workspaceId: string, tool: string, params: Record<string, string>): Promise<T | null> {
  const r = await swy("vault", tool, { params: { userId: "me", ...params } } satisfies SwyInput);
  const ok = r.kind === "ok" && r.status === 200;
  await finish({ workspaceId }, tool, params, ok
    ? { decision: "allowed", layer: "swytchcode", ruleId: null, message: "Read the inbox." }
    : r.kind === "blocked" ? { decision: "blocked", layer: "swytchcode", ruleId: r.ruleId, message: r.message }
      : { decision: "error", layer: "swytchcode", ruleId: null, message: r.kind === "error" ? r.message : "Gmail did not answer." });
  return ok ? (r.data as T) : null;
}

/** New mail meant for us, oldest first. The caller hands each one to the engine. Nothing is marked or moved in Gmail. */
export async function pullInbox(workspaceId: string): Promise<NewMessage[]> {
  if (process.env.GATEWAY !== "swytchcode" || !(await ownMailbox("vault"))) return [];
  const d = await db();
  const [w] = await d.select({ mode: workspaces.mode, createdAt: workspaces.createdAt }).from(workspaces).where(eq(workspaces.id, workspaceId));
  // Every practice company starts empty, so mail from before it was opened belongs to an earlier try.
  const since = w?.mode !== "live" && w ? new Date(w.createdAt).getTime() : 0;
  const after = since ? ` after:${Math.floor(since / 1000)}` : "";
  const list = await read<{ messages?: { id: string }[] }>(workspaceId, "gmail.user.messages.get", { labelIds: "INBOX", maxResults: String(PER_PULL), q: `{subject:${LABEL} label:${LABEL}}${after}` });
  const ids = (list?.messages ?? []).map((m) => m.id);
  if (!ids.length) return [];
  const seen = new Set((await d.select({ g: messages.gmailId }).from(messages).where(and(eq(messages.workspaceId, workspaceId), inArray(messages.gmailId, ids)))).map((r) => r.g));

  const out: NewMessage[] = [];
  let labelId: string | null | undefined;
  for (const id of ids.filter((i) => !seen.has(i)).reverse()) {
    const m = await read<GmailMessage>(workspaceId, "gmail.user.messages.get1", { id, format: "full" });
    if (!m || header(m, "X-Countersign-Alert") || Number(m.internalDate ?? since) < since) continue;
    if (!PREFIX.test(header(m, "Subject"))) {
      // Gmail finds the word anywhere in a subject. Without the prefix, only our own label counts.
      labelId ??= (await read<{ labels?: { id: string; name: string }[] }>(workspaceId, "gmail.user.labels.get", {}))?.labels?.find((l) => l.name === LABEL)?.id ?? null;
      if (!labelId || !m.labelIds?.includes(labelId)) continue;
    }
    // A practice company lives on its own clock, so the real arrival time would be months ahead of it.
    out.push({ ...parse(m), ...(w?.mode === "live" && m.internalDate && { receivedAt: new Date(Number(m.internalDate)).toISOString() }) });
  }
  return out;
}

/** Puts practice mail into the project's own inbox. It is inserted, not sent, so nobody else ever receives it. */
export async function seedInbox(list: NewMessage[]): Promise<number> {
  const me = process.env.GATEWAY === "swytchcode" ? await ownMailbox("vault") : null;
  if (!me) return 0;
  let done = 0;
  for (const m of list) {
    const text = [m.body, ...(m.attachments ?? []).map((a) => `\n[${a.name}]\n${a.text}`)].join("\n");
    const raw = rawMail({ from: { name: m.fromName, addr: m.fromAddr }, to: me, subject: `${LABEL}: ${m.subject}`, text });
    const r = await swy("vault", "gmail.user.messages.create", { params: { userId: "me" }, body: { raw, labelIds: ["INBOX", "UNREAD"] }, headers: { "Content-Type": "application/json" } });
    if (r.kind === "ok" && r.status === 200) done++;
  }
  return done;
}

const header = (m: GmailMessage, name: string) => m.payload?.headers?.find((h) => h.name.toLowerCase() === name.toLowerCase())?.value ?? "";
const decode = (s?: string) => (s ? Buffer.from(s, "base64url").toString("utf8") : "");
const flatten = (p?: Part): Part[] => (p ? [p, ...(p.parts ?? []).flatMap(flatten)] : []);
const plain = (html: string) => html.replace(/<(style|script)[\s\S]*?<\/\1>/gi, "").replace(/<br\s*\/?>|<\/(p|div|tr|li)>/gi, "\n").replace(/<[^>]+>/g, "")
  .replace(/&nbsp;/g, " ").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&").replace(/\n{3,}/g, "\n\n").trim();

/** Quoted text and comments can hold anything the sender typed, so they are taken out before the results are read. Null when they do not end cleanly. */
function bare(value: string): string | null {
  let out = "", depth = 0, quoted = false;
  for (let i = 0; i < value.length; i++) {
    const ch = value[i];
    // A quote inside a comment could be hiding where the comment ends.
    if (depth && (ch === '"' || ch === "\\")) return null;
    if (quoted && ch === "\\") i++;
    else if (quoted) quoted = ch !== '"';
    else if (ch === "(") depth++;
    else if (ch === ")" && depth) depth--;
    else if (depth) continue;
    else if (ch === '"') quoted = true;
    else out += ch;
  }
  return quoted || depth ? null : out;
}

/**
 * Anyone can type any address into "From". Gmail writes its own check on top of every message it receives, so only that
 * topmost header counts; one further down came with the message. It must say DMARC passed for the domain in "From".
 */
export function senderVerified(m: GmailMessage, addr: string): boolean {
  const all = (name: string) => m.payload?.headers?.filter((h) => h.name.toLowerCase() === name).map((h) => h.value) ?? [];
  const domain = addr.slice(addr.lastIndexOf("@") + 1);
  const [server, ...results] = (bare(all("authentication-results")[0] ?? "") ?? "").split(";").map((s) => s.trim().toLowerCase());
  const dmarc = results.filter((r) => /^dmarc\s*=/.test(r));
  if (all("from").length !== 1 || !addr.includes("@") || server !== "mx.google.com" || dmarc.length !== 1) return false;
  return /^dmarc\s*=\s*pass(\s|$)/.test(dmarc[0]) && dmarc[0].match(/\sheader\.from=(\S+)/)?.[1] === domain;
}

export function parse(m: GmailMessage): NewMessage {
  const parts = flatten(m.payload);
  const text = parts.find((p) => p.mimeType === "text/plain" && !p.filename);
  const html = parts.find((p) => p.mimeType === "text/html" && !p.filename);
  const from = header(m, "From");
  const addr = (from.match(/<([^<>]+)>\s*$/)?.[1] ?? from).trim().toLowerCase();
  return {
    channel: "email", gmailId: m.id, fromAddr: addr, senderVerified: senderVerified(m, addr), fromName: from.replace(/<[^<>]*>\s*$/, "").replace(/^\s*"|"\s*$/g, "").trim() || addr,
    subject: header(m, "Subject").replace(PREFIX, ""),
    body: (text ? decode(text.body?.data) : plain(decode(html?.body?.data))).trim(),
    // Only text files can be read. Other files are listed by name so a person knows they are there.
    attachments: parts.filter((p) => p.filename).map((p) => ({ name: p.filename!, text: p.mimeType?.startsWith("text/") ? decode(p.body?.data) : "" })),
  };
}
