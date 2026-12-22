import { and, eq } from "drizzle-orm";
import { traceChain } from "@/core/chain";
import { CHANGES_CONTROL } from "@/core/types";
import { db } from "@/db/client";
import { cases, evidence, messages, workspaces } from "@/db/schema";
import type { ActionResult, Engine } from "@/server/contracts";
import { verifier } from "@/server/gateway/verifier";
import { newId } from "@/server/ids";
import { record } from "@/server/journal";
import { rejectChange } from "./changes";
import { caseGraph } from "./graph";
import { waitingBills } from "./intake";
import { addNumber, whoAdded } from "./numbers";
import { receiptCheck } from "./recovery";
import { evidenceOf, getCase, getPerson, isOpen, liveTicket, load, now, updateCase, usd } from "./store";

const INBOX = "bills@ridgelinebuilders.com";
const no = (message: string): ActionResult => ({ ok: false, message });

/** One run per case at a time in this process. Across processes, the ticket and payment rules in the verifier hold. */
const slot = globalThis as unknown as { __countersignRuns?: Map<string, Promise<unknown>> };
const running = (slot.__countersignRuns ??= new Map());
async function oneAtATime<T>(key: string, job: () => Promise<T>): Promise<T> {
  const mine = (running.get(key) ?? Promise.resolve()).then(job, job);
  const settled = mine.catch(() => undefined);
  running.set(key, settled);
  try { return await mine; } finally { if (running.get(key) === settled) running.delete(key); }
}

async function runCase(ws: string, caseId: string): Promise<void> {
  const before = await getCase(ws, caseId);
  if (!before || !isOpen(before)) return;
  await oneAtATime(caseId, () => caseGraph.invoke({ ws, caseId }));
  await wakeBills(ws, caseId);
}

/** When a change to a vendor is decided either way, the bills that waited for it run again. */
async function wakeBills(ws: string, caseId: string): Promise<void> {
  const c = await getCase(ws, caseId);
  if (!c?.vendorId || c.kind === "bill" || isOpen(c)) return;
  for (const bill of await waitingBills(ws, c.vendorId)) await runCase(ws, bill.id);
}

export const engine: Engine = {
  async ingestMessage(ws, msg) {
    const d = await db();
    if (msg.gmailId) {
      const [seen] = await d.select().from(messages).where(and(eq(messages.workspaceId, ws), eq(messages.gmailId, msg.gmailId)));
      if (seen) return { messageId: seen.id, caseId: seen.caseId };
    }
    const messageId = newId("msg");
    await d.insert(messages).values({
      id: messageId, workspaceId: ws, channel: msg.channel ?? "email", fromName: msg.fromName.trim(), fromAddr: msg.fromAddr.trim(), toAddr: INBOX,
      subject: msg.subject, body: msg.body, attachments: msg.attachments ?? [], receivedAt: msg.receivedAt ?? (await now(ws)), gmailId: msg.gmailId ?? null, senderVerified: msg.senderVerified ?? null,
    });
    // Reading and opening a case is one at a time per workspace, so the same invoice sent twice at once cannot open two cases.
    const end = await oneAtATime(`ingest:${ws}`, () => caseGraph.invoke({ ws, messageId }));
    for (const id of end.alsoRun) await runCase(ws, id);
    if (end.caseId) await wakeBills(ws, end.caseId);
    return { messageId, caseId: end.caseId };
  },

  runCase,

  async logCall(ws, i) {
    const [c, caller] = await Promise.all([getCase(ws, i.caseId), getPerson(ws, i.callerId)]);
    if (!c || !caller) return no("We could not find that case or person.");
    if (!isOpen(c)) return no("This case is already closed.");
    if (!CHANGES_CONTROL.includes(c.kind)) return no("A bill is proven by its order and proof of work, not by a call.");
    const s = await load(ws, i.caseId);
    const contact = s.contacts.find((x) => x.id === i.contactId);
    if (!contact || contact.channel !== "phone") return no("Pick a phone number that belongs to this vendor or employee.");
    if (caller.id === s.claim.requesterId) return no(`${caller.name} asked for this change, so someone else has to make the call.`);

    const addedBy = await whoAdded(ws, contact.id);
    if (addedBy === caller.id) return no(`${caller.name} found this number, so someone else has to make the call.`);
    if (addedBy && !i.checkedSource) return no(`${(await getPerson(ws, addedBy))?.name ?? "Someone here"} added this number. Look it up there yourself before you call, then confirm that you did.`);

    const trusted = traceChain(contact.id, s.contacts).unbroken;
    const said = { confirmed: "and they said yes", denied: "and they said no", no_answer: "but nobody answered" }[i.outcome];
    const label = `${caller.name} called ${contact.label.replace(/^([^,]+), (.+)$/, "$1 ($2)")} ${said}`;
    // On a new vendor the finder already stands behind the listing. Elsewhere there is no such item, so they are named here.
    const finder = addedBy && c.kind !== "new_vendor" ? [`employee:${addedBy}` as const] : [];
    const saved = await (await db()).transaction(async (tx) => {
      // The change is applied under the same lock, so an answer either counts before that or is refused as too late.
      await tx.select({ id: workspaces.id }).from(workspaces).where(eq(workspaces.id, ws)).for("update");
      const [still] = await tx.select({ status: cases.status }).from(cases).where(and(eq(cases.workspaceId, ws), eq(cases.id, c.id)));
      if (!still || !isOpen(still)) return false;
      await tx.insert(evidence).values({
        id: newId("ev"), workspaceId: ws, caseId: c.id, factKey: c.factKey, kind: "phone_call", label, result: i.outcome === "no_answer" ? "nothing" : i.outcome,
        forgers: [`phone:${contact.value}`, `employee:${caller.id}`, ...finder], contactId: contact.id, recordedCall: i.outcome !== "no_answer", actorId: caller.id, at: s.at, detail: i.note ?? null,
      });
      return true;
    });
    if (!saved) return no("This case was closed before your call was saved. If they said no, tell the controller now.");
    await record(ws, { caseId: c.id, actor: caller.id, type: "call", title: label, data: { contactId: contact.id, outcome: i.outcome, trusted, ...(addedBy && { checkedSource: true }) } });
    await runCase(ws, c.id);
    if (i.outcome === "no_answer") return { ok: true, message: "Saved. Nobody answered, so nothing changes yet." };
    if (!trusted) return { ok: true, message: "Saved, but it does not count. That number was never confirmed through one we already trusted." };
    const after = (await getCase(ws, c.id))!;
    if (after.status === "rejected") return { ok: true, message: "They said no, so the request is rejected. No money can move because of it." };
    if (after.status === "done") return { ok: true, message: "Confirmed. The change is now on file." };
    return { ok: true, message: `Saved. ${after.plan?.why ?? after.rulingDetail?.reason ?? "More proof is still needed."}` };
  },

  async addNumber(ws, i) {
    const saved = await addNumber(ws, i);
    if (saved.ok) await runCase(ws, i.caseId);
    return saved;
  },

  async approveTicket(ws, i) {
    const [c, person, t] = await Promise.all([getCase(ws, i.caseId), getPerson(ws, i.approverId), liveTicket(ws, i.caseId)]);
    if (!c || !person) return no("We could not find that case or person.");
    if (!isOpen(c) || !t) return no("There is no payment waiting for approval on this case.");
    if (person.role !== "controller" && person.role !== "owner") return no(`${person.name} cannot approve payments. A controller or the owner has to.`);
    if (t.fingerprint !== i.cardFingerprint) return no("This payment changed after you opened it. Look at it again before you approve.");
    const s = await load(ws, c.id);
    // The call that proved a new account may sit in the bank change case, not in this bill.
    const origin = s.accounts.find((a) => a.id === t.accountId)?.caseId;
    const [here, there, change] = await Promise.all([evidenceOf(ws, c.id), origin ? evidenceOf(ws, origin) : [], origin ? getCase(ws, origin) : null]);
    if ([...here, ...there].some((e) => e.kind === "phone_call" && e.actorId === person.id)) return no(`${person.name} made the call for this payment, so someone else has to approve it.`);
    if (person.id === s.claim.requesterId || (change?.kind === "payroll_change" && change.employeeId === person.id)) return no(`${person.name} asked for this, so someone else has to approve it.`);

    if (t.state !== "approved") {
      const ok = await verifier.approve(ws, t.id, person.id, i.cardFingerprint);
      if (!ok.ok) {
        await updateCase(ws, c.id, { status: "held", plan: { action: "hold", why: ok.message, by: "code" } });
        await record(ws, { caseId: c.id, actor: "code", type: "held", title: ok.message, data: { ruleId: ok.ruleId } });
        return no(ok.message);
      }
      await record(ws, { caseId: c.id, actor: person.id, type: "approved", title: `${person.name} approved ${usd(t.amountCents)} to ${s.who}`, data: { ticketId: t.id, approvalId: ok.approvalId, fingerprint: t.fingerprint } });
    }
    // The run checks the evidence again, so an approval cannot carry a payment whose proof has since fallen.
    await runCase(ws, c.id);
    const after = (await getCase(ws, c.id))!;
    return after.status === "paid" || after.status === "done" ? { ok: true, message: `Approved. ${usd(t.amountCents)} is on its way to ${s.who}.` } : no(after.plan?.why ?? "The payment did not go through.");
  },

  async rejectCase(ws, i) {
    const [c, person] = await Promise.all([getCase(ws, i.caseId), getPerson(ws, i.personId)]);
    if (!c || !person) return no("We could not find that case or person.");
    const why = i.note?.trim() || `${person.name} rejected it.`;
    const refused = await oneAtATime(c.id, async () => rejectChange(await load(ws, c.id), person.id, why, `${person.name} rejected this request. No money moved.`));
    if (refused) return no(refused);
    await wakeBills(ws, c.id);
    return { ok: true, message: "Rejected. No money moved." };
  },

  receiptCheck,
};
