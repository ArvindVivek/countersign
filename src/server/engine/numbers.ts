import { and, asc, eq, or } from "drizzle-orm";
import { trustedPhone } from "@/core/chain";
import { CHANGES_CONTROL, type ContactOrigin } from "@/core/types";
import { db } from "@/db/client";
import { cases, contacts, evidence, journal, messages, workspaces } from "@/db/schema";
import type { ActionResult, PhoneSource } from "@/server/contracts";
import { newId } from "@/server/ids";
import { record } from "@/server/journal";
import { getCase, getPerson, isOpen, load } from "./store";

const no = (message: string): ActionResult => ({ ok: false, message });
const SOURCE: Record<PhoneSource, { origin: ContactOrigin; text: string; found: string }> = {
  license_list: { origin: "independent", text: "state license list", found: "found this number on the state license list" },
  directory: { origin: "independent", text: "public business directory", found: "found this number in a public business directory" },
  contract: { origin: "contract", text: "signed contract", found: "found this number in the signed contract" },
  in_person: { origin: "in_person", text: "given in person", found: "was given this number in person" },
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
  const [listed] = await (await db()).select({ by: evidence.actorId }).from(evidence).where(and(eq(evidence.workspaceId, ws), eq(evidence.kind, "listing"), eq(evidence.contactId, contactId))).limit(1);
  if (listed?.by) return listed.by;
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
  // One person's word is not enough for a company we have never met. Someone else has to be able to find the number too.
  if (c.kind === "new_vendor" && i.source === "in_person") return no("For a new vendor, use a number that someone else here can look up too.");
  const enough = no(`We already have a number we trust for ${s.who}. Call that one.`);
  if (trustedPhone(s.ownerId, s.contacts)) return enough;

  const d = await db();
  const [known, mail] = await Promise.all([
    d.select().from(contacts).where(and(eq(contacts.workspaceId, ws), eq(contacts.value, value))),
    d.select({ subject: messages.subject, body: messages.body, attachments: messages.attachments, read: messages.read }).from(messages).where(and(eq(messages.workspaceId, ws), or(eq(messages.caseId, c.id), eq(messages.id, c.messageId ?? "")))),
  ]);
  if (known.some((k) => k.state === "revoked")) return no("We stopped trusting this number in an earlier case. Find another one.");
  if (known.some((k) => k.ownerId !== s.ownerId)) return no("This number already belongs to someone else in our records.");
  const last10 = value.slice(-10), sent = JSON.stringify(mail).replace(/[\s().+-]/g, "");
  if (!MAY_MATCH_EMAIL.includes(i.source) && sent.includes(last10)) return no("This is the number in the request itself, so the sender could answer it. Find a number somewhere they do not control.");

  const { origin, text, found } = SOURCE[i.source], id = newId("ct"), ownerId = s.ownerId;
  const refused = await d.transaction(async (tx) => {
    // Two numbers saved at once would leave one without a known finder, so the check and the save happen under the lock.
    await tx.select({ id: workspaces.id }).from(workspaces).where(eq(workspaces.id, ws)).for("update");
    const [still] = await tx.select({ status: cases.status }).from(cases).where(and(eq(cases.workspaceId, ws), eq(cases.id, c.id)));
    if (!still || !isOpen(still)) return no("This case is already closed.");
    if (trustedPhone(ownerId, await tx.select().from(contacts).where(and(eq(contacts.workspaceId, ws), eq(contacts.ownerId, ownerId))).orderBy(asc(contacts.validFrom)))) return enough;
    await tx.insert(contacts).values({ id, workspaceId: ws, ownerId, channel: "phone", value, label: `${s.who}, ${text}`, origin, state: "trusted", validFrom: s.at });
    // For a new vendor the listing is part of the proof. For anyone else it only says who found the number.
    await tx.insert(evidence).values({
      id: newId("ev"), workspaceId: ws, caseId: c.id, factKey: c.kind === "new_vendor" ? c.factKey : `${ownerId}.phone=${id}`, kind: "listing", label: `${person.name} ${found}`,
      result: "confirmed", forgers: [`employee:${person.id}`], contactId: id, actorId: person.id, at: s.at, detail: i.where?.trim() || null,
    });
    return null;
  });
  if (refused) return refused;
  await record(ws, { caseId: c.id, actor: person.id, type: "number_added", title: `${person.name} added a phone number for ${s.who} from: ${text}`, data: { contactId: id, source: i.source, where: i.where?.trim() || null } });
  return { ok: true, message: `Saved. Now someone other than ${person.name} has to look it up too and call it.` };
}
