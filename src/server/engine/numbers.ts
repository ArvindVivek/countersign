import { and, eq } from "drizzle-orm";
import { trustedPhone } from "@/core/chain";
import { CHANGES_CONTROL, type ContactOrigin } from "@/core/types";
import { db } from "@/db/client";
import { contacts, journal, messages } from "@/db/schema";
import type { ActionResult, PhoneSource } from "@/server/contracts";
import { newId } from "@/server/ids";
import { getCase, getPerson, isOpen, load, note } from "./store";

const no = (message: string): ActionResult => ({ ok: false, message });
const SOURCE: Record<PhoneSource, { origin: ContactOrigin; text: string }> = {
  license_list: { origin: "independent", text: "state license list" },
  directory: { origin: "independent", text: "public business directory" },
  contract: { origin: "contract", text: "signed contract" },
  in_person: { origin: "in_person", text: "given in person" },
};
/** Paper and a face are fine even when the email shows the same number. A web search may just lead back to the sender's own page. */
const MAY_MATCH_EMAIL: PhoneSource[] = ["contract", "in_person"];

/** "+15555550123" for a US number typed any way, or null when it is not a phone number. */
export function toE164(typed: string): string | null {
  const d = typed.replace(/\D/g, "");
  if (typed.trim().startsWith("+")) return d.length >= 8 && d.length <= 15 ? `+${d}` : null;
  if (d.length === 10) return `+1${d}`;
  return d.length === 11 && d.startsWith("1") ? `+${d}` : null;
}

/** The person who looked the number up. They could have planted it, so they may not also be the one who calls it. */
export async function whoAdded(ws: string, contactId: string): Promise<string | null> {
  const rows = await (await db()).select({ actor: journal.actor, data: journal.data }).from(journal).where(and(eq(journal.workspaceId, ws), eq(journal.type, "number_added")));
  return rows.find((r) => r.data.contactId === contactId)?.actor ?? null;
}

/** Saves a number our own staff found. Only for a vendor or employee with no trusted number, so it cannot replace a good one. */
export async function addNumber(ws: string, i: { caseId: string; personId: string; phone: string; source: PhoneSource; where?: string }): Promise<ActionResult> {
  const [c, person] = await Promise.all([getCase(ws, i.caseId), getPerson(ws, i.personId)]);
  if (!c || !person) return no("We could not find that case or person.");
  if (!isOpen(c) || !CHANGES_CONTROL.includes(c.kind)) return no("This case does not need a phone call.");
  const value = toE164(i.phone);
  if (!value) return no("That does not look like a full phone number.");
  const s = await load(ws, c.id);
  if (!s.ownerId) return no("We do not know who this request is about yet.");
  if (person.id === s.claim.requesterId) return no(`${person.name} asked for this change, so someone else has to find the number.`);
  if (trustedPhone(s.ownerId, s.contacts)) return no(`We already have a number we trust for ${s.who}. Call that one.`);

  const d = await db();
  const [known, mail] = await Promise.all([
    d.select().from(contacts).where(and(eq(contacts.workspaceId, ws), eq(contacts.value, value))),
    d.select({ subject: messages.subject, body: messages.body, attachments: messages.attachments, read: messages.read }).from(messages).where(and(eq(messages.workspaceId, ws), eq(messages.caseId, c.id))),
  ]);
  if (known.some((k) => k.state === "revoked")) return no("We stopped trusting this number in an earlier case. Find another one.");
  if (known.some((k) => k.ownerId !== s.ownerId)) return no("This number already belongs to someone else in our records.");
  const last10 = value.slice(-10), sent = JSON.stringify(mail).replace(/[\s().+-]/g, "");
  if (!MAY_MATCH_EMAIL.includes(i.source) && sent.includes(last10)) return no("This is the number in the request itself, so the sender could answer it. Find a number somewhere they do not control.");

  const { origin, text } = SOURCE[i.source], id = newId("ct");
  await d.insert(contacts).values({ id, workspaceId: ws, ownerId: s.ownerId, channel: "phone", value, label: `${s.who}, ${text}`, origin, state: "trusted", validFrom: s.at });
  await note(ws, c.id, person.id, "number_added", `${person.name} added a phone number for ${s.who} from: ${text}`, { contactId: id, source: i.source, where: i.where?.trim() || null });
  return { ok: true, message: `Saved. Now someone other than ${person.name} has to call it.` };
}
