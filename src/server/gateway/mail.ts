import { swy, type SwyProject } from "./swy";

const oneLine = (s: string) => s.replace(/[\r\n]+/g, " ").trim();
const word = (s: string) => (/^[\x20-\x7e]*$/.test(s) ? s : `=?UTF-8?B?${Buffer.from(s).toString("base64")}?=`);
export interface Mail { from?: { name: string; addr: string }; to: string; subject: string; text: string; headers?: Record<string, string> }

/** A plain text email in the form Gmail takes. Line breaks are removed from headers so text from a sender cannot add one. */
export function rawMail(m: Mail): string {
  const lines = [
    ...(m.from ? [`From: ${word(oneLine(m.from.name)).replace(/["<>]/g, "")} <${oneLine(m.from.addr).replace(/[<>\s]/g, "")}>`] : []),
    `To: ${oneLine(m.to)}`, `Subject: ${word(oneLine(m.subject))}`,
    ...Object.entries(m.headers ?? {}).map(([k, v]) => `${k}: ${oneLine(v)}`),
    "MIME-Version: 1.0", "Content-Type: text/plain; charset=UTF-8", "Content-Transfer-Encoding: base64", "",
    Buffer.from(m.text).toString("base64").replace(/.{76}/g, "$&\r\n"),
  ];
  return Buffer.from(lines.join("\r\n")).toString("base64url");
}

/** The only mailbox this app may touch: the one alerts go to. */
export const ownAddress = () => process.env.ALERT_TO?.trim().toLowerCase() || null;

/**
 * True on a server that one person runs for themselves, such as the one the demo is filmed on. There a practice company may read
 * the real mailbox and mail its alerts. On a public server every visitor would share that mailbox, so it stays off.
 */
export const privateMailbox = () => process.env.PRIVATE_DEMO === "1" && process.env.GATEWAY === "swytchcode" && !!ownAddress();

const checked = new Map<SwyProject, string>();
/** Asks Gmail whose mailbox is connected before the first mail call of this process. Null when it is not ours. */
export async function ownMailbox(project: SwyProject): Promise<string | null> {
  const want = ownAddress();
  if (!want) return null;
  if (checked.get(project) === want) return want;
  const r = await swy(project, "gmail.user.profile.get", { params: { userId: "me" } });
  const got = r.kind === "ok" && r.status === 200 ? String((r.data as { emailAddress?: string } | null)?.emailAddress ?? "").toLowerCase() : null;
  if (got !== want) {
    console.error("[mail] the connected mailbox is not the one in ALERT_TO, so no mail call was made");
    return null;
  }
  checked.set(project, want);
  return want;
}
export const forgetMailbox = () => checked.clear();
