import { and, eq, inArray } from "drizzle-orm";
import type { Fact } from "@/core/types";
import { db } from "@/db/client";
import { accounts, cases, contacts, facts, payments, tickets, vendors, workspaces } from "@/db/schema";
import { settleStored } from "@/server/gateway/proof";
import { waitingBills } from "./intake";
import { contactText, isOpen, killTickets, namedContacts, note, updateCase, type Loaded } from "./store";

type Rows = Pick<Loaded, "evidence" | "contacts"> & { c: Loaded["c"] };

/** The fact that says a contact is good. Older records may keep a phone and an email under a single fact. */
function contactFact(all: Fact[], s: Rows, contactId: string | null | undefined): Fact | undefined {
  const contact = s.contacts.find((c) => c.id === contactId) as (Loaded["contacts"][number] & { caseId?: string | null }) | undefined;
  if (!contact) return undefined;
  const siblings = s.contacts.filter((c) => contact.caseId && (c as typeof contact).caseId === contact.caseId).map((c) => c.id);
  return all.find((f) => f.value === contact.id) ?? all.find((f) => siblings.includes(f.value));
}

/** The contact this change rests on: the one we called, or with the rule off, the sender's own address. */
export function restsOn(s: Rows): string | null {
  const counted = new Set(s.c.rulingDetail?.counted ?? []);
  const call = s.evidence.findLast((e) => e.recordedCall && e.result === "confirmed" && counted.has(e.id));
  return call?.contactId ?? s.evidence.find((e) => e.contactId)?.contactId ?? null;
}

/**
 * Makes a proven change real: the old value ends, the new one starts, and the books say what it rests on.
 * A "no" on the phone or a rejection may have landed since the plan was made, so the case is judged again under the lock.
 * False means nothing was changed.
 */
export async function applyChange(s: Loaded, ruleWasOff: boolean): Promise<boolean> {
  const d = await db(), ws = s.w.id, at = s.at, ownerId = s.ownerId!;
  const done = await d.transaction(async (tx) => {
    const [w] = await tx.select().from(workspaces).where(eq(workspaces.id, ws)).for("update");
    const [stored] = await tx.select().from(cases).where(and(eq(cases.workspaceId, ws), eq(cases.id, s.c.id)));
    if (!stored || !isOpen(stored)) return null;
    const { ruling, items, book } = await settleStored(tx, stored);
    const ruleOff = ruleWasOff && !w.settings.evidenceRule;
    if (!ruleOff && ruling.ruling !== "proven") return null;

    const c = ruleOff ? stored : { ...stored, ruling: ruling.ruling, rulingDetail: ruling };
    const own = book.filter((x) => x.ownerId === ownerId), rows: Rows = { c, evidence: items, contacts: own };
    const contactId = restsOn(rows), parent = contactFact(await tx.select().from(facts).where(eq(facts.workspaceId, ws)), rows, contactId);
    const fact = (id: string, key: string, value: string) => ({
      id: `${id}_fact`, workspaceId: ws, key, value, state: "active" as const, evidenceIds: items.filter((e) => ruleOff || ruling.counted.includes(e.id)).map((e) => e.id),
      dependsOn: parent ? [parent.id] : [], caseId: c.id, validFrom: at, validTo: null,
    });
    const old = c.kind === "contact_change" ? []
      : (await tx.select().from(accounts).where(and(eq(accounts.workspaceId, ws), eq(accounts.ownerId, ownerId), eq(accounts.state, "on_file")))).filter((a) => a.id !== c.accountId);
    const added = c.kind === "contact_change" ? own.filter((x) => x.state === "unconfirmed" && namedContacts(c).includes(x.id)) : [];
    for (const x of added) {
      // With the rule off nobody confirmed it, so the chain stays visibly broken.
      await tx.update(contacts).set({ state: "trusted", validFrom: at, confirmedThroughId: ruleOff ? null : contactId }).where(eq(contacts.id, x.id));
      const f = fact(x.id, `${ownerId}.contact`, x.id);
      await tx.insert(facts).values(f).onConflictDoUpdate({ target: facts.id, set: f });
    }
    if (c.kind !== "contact_change") {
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
    await tx.update(cases).set({ status: "done", ruling: c.ruling, rulingDetail: c.rulingDetail, closedAt: at, updatedAt: at }).where(eq(cases.id, c.id));
    return { c, ruleOff, old, added, contactId, parent };
  });
  if (!done) return false;
  const { c, ruleOff, old, added, contactId, parent } = done;
  // A ticket rests on the account it names. When the account changes, the ticket dies and the bill starts again.
  if (c.vendorId && c.accountId) {
    const bills = await waitingBills(ws, c.vendorId);
    await killTickets(ws, bills.map((b) => b.id));
    for (const b of bills) await updateCase(ws, b.id, { accountId: c.accountId });
  }
  const what = c.kind === "contact_change" ? `New contact details for ${s.who} are now on file: ${added.map(contactText).join(" and ")}`
    : c.kind === "new_vendor" ? `${s.who} is now a vendor` : `${s.who} is now paid at the account ending ${s.proposed?.last4}`;
  await note(ws, c.id, "code", ruleOff ? "applied_unproven" : "applied", ruleOff ? `${what}, on the sender's word alone` : what,
    { accountId: c.accountId, replacedAccountIds: old.map((a) => a.id), contactId: c.contactId, addedContactIds: added.map((x) => x.id), restsOnContactId: contactId, restsOnFactId: parent?.id ?? null });
  return true;
}

const UNDERWAY = ["waiting", "sent", "arrived", "doubted"] as const;
const TOO_LATE: Record<(typeof UNDERWAY)[number], string> = {
  waiting: "A payment for this case is already waiting at the bank, so the case can no longer be rejected.",
  sent: "The money for this case was already sent, so it can no longer be rejected.",
  arrived: "The money for this case was sent and has arrived, so it can no longer be rejected.",
  doubted: "The money for this case was sent and never arrived. We are trying to get it back, so the case cannot be rejected.",
};

/** Closes a request for good. Returns why not when money is already on its way or the case is finished; then nothing changes. */
export async function rejectChange(s: Loaded, actor: string, why: string, summary?: string): Promise<string | null> {
  const d = await db(), { c, at } = s, ws = s.w.id;
  const refused = await d.transaction(async (tx) => {
    // Payments are made under the same lock, so "no money moved" is still true when it is written down.
    await tx.select({ id: workspaces.id }).from(workspaces).where(eq(workspaces.id, ws)).for("update");
    const made = await tx.select({ state: payments.state }).from(payments).where(and(eq(payments.workspaceId, ws), eq(payments.caseId, c.id), inArray(payments.state, [...UNDERWAY])));
    if (made.length) return TOO_LATE[made[0].state as (typeof UNDERWAY)[number]];
    const [stored] = await tx.select({ status: cases.status }).from(cases).where(and(eq(cases.workspaceId, ws), eq(cases.id, c.id)));
    if (!stored || !isOpen(stored)) return "This case is already closed.";
    if (c.kind !== "bill") {
      if (s.proposed?.state === "proposed") await tx.update(accounts).set({ state: "rejected", validTo: at }).where(eq(accounts.id, s.proposed.id));
      const gone = s.contacts.filter((x) => x.state === "unconfirmed" && (x.id === c.contactId || (c.kind === "contact_change" && namedContacts(c).includes(x.id)) || (x as { caseId?: string | null }).caseId === c.id));
      if (gone.length) await tx.update(contacts).set({ state: "revoked", validTo: at }).where(inArray(contacts.id, gone.map((x) => x.id)));
      if (c.kind === "new_vendor" && s.vendor?.status === "pending") await tx.update(vendors).set({ status: "frozen" }).where(eq(vendors.id, s.vendor.id));
    }
    await tx.update(tickets).set({ state: "dead" }).where(and(eq(tickets.workspaceId, ws), eq(tickets.caseId, c.id), inArray(tickets.state, ["issued", "approved"])));
    await tx.update(cases).set({ status: "rejected", closedAt: at, updatedAt: at, plan: { action: "reject", why, by: actor === "planner" ? "planner" : "code" }, ...(summary && { summary }) }).where(eq(cases.id, c.id));
    return null;
  });
  if (refused) return refused;
  await note(ws, c.id, actor, "rejected", `Rejected: ${c.title}`, { why });
  const linked = [...new Set(c.signals.flatMap((x) => x.caseIds))].filter((id) => id !== c.id);
  if (c.signals.length) await note(ws, c.id, "code", "linked", `Linked warnings to look at: ${c.signals.map((x) => x.label.toLowerCase()).join("; ")}`, { signals: c.signals, linkedCaseIds: linked });
  return null;
}
