import { and, eq, inArray } from "drizzle-orm";
import type { Fact } from "@/core/types";
import { db } from "@/db/client";
import { accounts, cases, contacts, facts, vendors } from "@/db/schema";
import { waitingBills } from "./intake";
import { factsOf, killTickets, note, updateCase, type Loaded } from "./store";

/** The fact that says a contact is good. One request can add a phone and an email under a single fact. */
function contactFact(all: Fact[], s: Loaded, contactId: string | null | undefined): Fact | undefined {
  const contact = s.contacts.find((c) => c.id === contactId) as (Loaded["contacts"][number] & { caseId?: string | null }) | undefined;
  if (!contact) return undefined;
  const siblings = s.contacts.filter((c) => contact.caseId && (c as typeof contact).caseId === contact.caseId).map((c) => c.id);
  return all.find((f) => f.value === contact.id) ?? all.find((f) => siblings.includes(f.value));
}

/** The contact this change rests on: the one we called, or with the rule off, the sender's own address. */
export function restsOn(s: Loaded): string | null {
  const counted = new Set(s.c.rulingDetail?.counted ?? []);
  const call = s.evidence.findLast((e) => e.recordedCall && e.result === "confirmed" && counted.has(e.id));
  return call?.contactId ?? s.evidence.find((e) => e.contactId)?.contactId ?? null;
}

/** Makes a proven change real: the old value ends, the new one starts, and the books say what it rests on. */
export async function applyChange(s: Loaded, ruleOff: boolean): Promise<void> {
  const d = await db(), ws = s.w.id, { c, at } = s;
  const ownerId = s.ownerId!, contactId = restsOn(s), all = await factsOf(ws);
  const parent = contactFact(all, s, contactId);
  const fact = (id: string, key: string, value: string) => ({
    id: `${id}_fact`, workspaceId: ws, key, value, state: "active" as const, evidenceIds: s.evidence.filter((e) => ruleOff || c.rulingDetail?.counted.includes(e.id)).map((e) => e.id),
    dependsOn: parent ? [parent.id] : [], caseId: c.id, validFrom: at, validTo: null,
  });
  const old = c.kind === "contact_change" ? [] : s.accounts.filter((a) => a.state === "on_file" && a.id !== c.accountId);
  await d.transaction(async (tx) => {
    if (c.kind === "contact_change") {
      const added = s.contacts.filter((x) => x.state === "unconfirmed" && (x.id === c.contactId || (x as { caseId?: string | null }).caseId === c.id));
      for (const x of added) {
        // With the rule off nobody confirmed it, so the chain stays visibly broken.
        await tx.update(contacts).set({ state: "trusted", validFrom: at, confirmedThroughId: ruleOff ? null : contactId }).where(eq(contacts.id, x.id));
        const f = fact(x.id, `${ownerId}.contact`, x.id);
        await tx.insert(facts).values(f).onConflictDoUpdate({ target: facts.id, set: f });
      }
    } else {
      if (old.length) {
        await tx.update(accounts).set({ state: "revoked", validTo: at }).where(inArray(accounts.id, old.map((a) => a.id)));
        await tx.update(facts).set({ state: "closed", validTo: at }).where(and(eq(facts.workspaceId, ws), eq(facts.key, `${ownerId}.account`), eq(facts.state, "active")));
      }
      if (c.accountId) {
        await tx.update(accounts).set({ state: "on_file", validFrom: at }).where(eq(accounts.id, c.accountId));
        await tx.insert(facts).values(fact(c.accountId, `${ownerId}.account`, c.accountId)).onConflictDoNothing();
      }
      if (c.kind === "new_vendor") await tx.update(vendors).set({ status: "active" }).where(eq(vendors.id, ownerId));
    }
    await tx.update(cases).set({ status: "done", closedAt: at, updatedAt: at }).where(eq(cases.id, c.id));
  });
  // A ticket rests on the account it names. When the account changes, the ticket dies and the bill starts again.
  if (c.vendorId && c.accountId) {
    const bills = await waitingBills(ws, c.vendorId);
    await killTickets(ws, bills.map((b) => b.id));
    for (const b of bills) await updateCase(ws, b.id, { accountId: c.accountId });
  }
  const what = c.kind === "contact_change" ? `New contact details for ${s.who} are now on file`
    : c.kind === "new_vendor" ? `${s.who} is now a vendor` : `${s.who} is now paid at the account ending ${s.proposed?.last4}`;
  await note(ws, c.id, "code", ruleOff ? "applied_unproven" : "applied", ruleOff ? `${what}, on the sender's word alone` : what,
    { accountId: c.accountId, replacedAccountIds: old.map((a) => a.id), contactId: c.contactId, restsOnContactId: contactId, restsOnFactId: parent?.id ?? null });
}

export async function rejectChange(s: Loaded, actor: string, why: string): Promise<void> {
  const d = await db(), { c, at } = s, ws = s.w.id;
  if (c.kind !== "bill") {
    if (s.proposed?.state === "proposed") await d.update(accounts).set({ state: "rejected", validTo: at }).where(eq(accounts.id, s.proposed.id));
    const gone = s.contacts.filter((x) => x.state === "unconfirmed" && (x.id === c.contactId || (x as { caseId?: string | null }).caseId === c.id));
    if (gone.length) await d.update(contacts).set({ state: "revoked", validTo: at }).where(inArray(contacts.id, gone.map((x) => x.id)));
    if (c.kind === "new_vendor" && s.vendor?.status === "pending") await d.update(vendors).set({ status: "frozen" }).where(eq(vendors.id, s.vendor.id));
  }
  await killTickets(ws, [c.id]);
  await updateCase(ws, c.id, { status: "rejected", closedAt: at });
  await note(ws, c.id, actor, "rejected", `Rejected: ${c.title}`, { why });
  const linked = [...new Set(c.signals.flatMap((x) => x.caseIds))].filter((id) => id !== c.id);
  if (c.signals.length) await note(ws, c.id, "code", "linked", `Linked warnings to look at: ${c.signals.map((x) => x.label.toLowerCase()).join("; ")}`, { signals: c.signals, linkedCaseIds: linked });
}
