import { and, eq, inArray, ne } from "drizzle-orm";
import { traceChain, trustedPhone } from "@/core/chain";
import type { UnwindItem } from "@/core/types";
import { unwind, type UnwindRoot } from "@/core/unwind";
import { db } from "@/db/client";
import { accounts, cases, contacts, evidence, facts, messages, payments, people, tickets, vendors } from "@/db/schema";
import type { ActionResult } from "@/server/contracts";
import { handledBy } from "@/server/gateway/proof";
import { newId } from "@/server/ids";
import { record } from "@/server/journal";
import { restsOn } from "./changes";
import { factsOf, getPerson, killTickets, load, updateCase, usd, type AccountRow } from "./store";

export async function receiptCheck(ws: string, i: { paymentId: string; personId: string; outcome: "arrived" | "missing"; note?: string }): Promise<ActionResult> {
  const d = await db();
  const [p] = await d.select().from(payments).where(and(eq(payments.workspaceId, ws), eq(payments.id, i.paymentId)));
  const person = await getPerson(ws, i.personId);
  if (!p || !person) return { ok: false, message: "We could not find that payment or person." };
  if (p.state === "arrived" && i.outcome === "arrived") return { ok: true, message: "This payment is already marked as arrived." };
  // A server that stopped halfway leaves the payment in doubt but the case untouched. Then the recovery runs again.
  const [mine] = await d.select({ status: cases.status }).from(cases).where(and(eq(cases.workspaceId, ws), eq(cases.id, p.caseId)));
  const again = p.state === "doubted" && i.outcome === "missing" && mine?.status !== "recovering";
  if (p.state === "doubted" && i.outcome === "missing" && !again) return { ok: true, message: "Recovery has already started for this payment." };
  if (p.state !== "sent" && !again) return { ok: false, message: "Only a payment that was sent can be checked." };

  const s = await load(ws, p.caseId);
  const phone = trustedPhone(p.vendorId, s.contacts);
  // A false "it arrived" would end the watch, so it needs a trusted number. A false "missing" only pauses payments.
  if (!phone && i.outcome === "arrived") return { ok: false, message: "We have no trusted number for this vendor, so nobody can confirm the money arrived." };
  if (i.outcome === "arrived") {
    // Whoever helped a false payment through could also end the search for the money, so someone else has to ask.
    const hand = await handledBy(d, { workspaceId: ws, caseId: p.caseId, accountId: p.accountId, orderId: s.c.orderId });
    if (hand.callers.has(person.id)) return { ok: false, message: `${person.name} made the call this payment rests on, so someone else has to ask if the money arrived.` };
    const staff = await d.select({ id: people.id }).from(people).where(eq(people.workspaceId, ws));
    if (hand.all.has(person.id) && staff.some((x) => !hand.all.has(x.id))) return { ok: false, message: `${person.name} helped check this payment, so someone else has to ask if the money arrived.` };
  }
  // Two people may answer at once. The first answer wins, and the second is told to look again.
  const moved = await d.update(payments).set({ state: i.outcome === "arrived" ? "arrived" : "doubted" }).where(and(eq(payments.id, p.id), eq(payments.state, again ? "doubted" : "sent"))).returning({ id: payments.id });
  if (!moved.length) return { ok: false, message: "Someone just changed this payment. Look at it again." };
  await d.insert(evidence).values({
    id: newId("ev"), workspaceId: ws, caseId: p.caseId, factKey: `${p.id}.arrived`, kind: "receipt_check", result: i.outcome === "arrived" ? "confirmed" : "denied",
    label: `${s.who} says the money ${i.outcome === "arrived" ? "arrived" : "never arrived"}`, forgers: [...(phone ? [`phone:${phone.value}` as const] : []), `employee:${person.id}`],
    contactId: phone?.id ?? null, recordedCall: !!phone, actorId: person.id, at: s.at, detail: i.note ?? null,
  });
  if (i.outcome === "arrived") {
    await updateCase(ws, p.caseId, { status: "done", closedAt: s.at, summary: `${s.who} was paid ${usd(p.amountCents)} and confirmed that it arrived.` }, ["paid", "done"]);
    await record(ws, { caseId: p.caseId, actor: person.id, type: "arrived", title: `${person.name} asked ${s.who} on ${phone!.label}: the money arrived`, data: { paymentId: p.id } });
    return { ok: true, message: "Marked as arrived. This case is done." };
  }
  await record(ws, { caseId: p.caseId, actor: person.id, type: "missing", title: `${person.name} asked ${s.who}${phone ? ` on ${phone.label}` : ""}: the ${usd(p.amountCents)} never arrived`, data: { paymentId: p.id } });
  const account = s.accounts.find((a) => a.id === p.accountId)!;
  let frozen = 0;
  try {
    const undone = await undoLie(ws, p, account);
    frozen = await freezeLinked(ws, p, s.message?.fromAddr ?? null, undone > 0);
  } catch (e) {
    // Without this, a crash halfway would leave the payment looking handled, and nobody could start the recovery again.
    await d.update(payments).set({ state: "sent" }).where(and(eq(payments.id, p.id), eq(payments.state, "doubted")));
    throw e;
  }
  return { ok: true, message: `Recovery started. ${frozen ? `${frozen} other ${frozen === 1 ? "payment is" : "payments are"} frozen and the` : "The"} recall request is ready.` };
}

type Payment = typeof payments.$inferSelect;

/** Walks forward from the first thing that was false. An account that never changed has no lie behind it, so nothing falls. */
async function undoLie(ws: string, p: Payment, account: AccountRow): Promise<number> {
  if (!account.caseId) return 0;
  const d = await db();
  const change = await load(ws, account.caseId);
  const [allFacts, unsafe] = [await factsOf(ws), await d.select().from(payments).where(and(eq(payments.workspaceId, ws), inArray(payments.state, ["waiting", "sent", "doubted"])))];
  const via = restsOn(change);
  const accountFact = allFacts.find((f) => f.value === account.id && f.caseId === account.caseId);
  const badContact = via && !traceChain(via, change.contacts).unbroken ? change.contacts.find((c) => c.id === via) : undefined;
  // The contact's own fact may name the phone while the sender used the email from the same request. Start at the one on the books.
  const parentFact = allFacts.find((f) => accountFact?.dependsOn.includes(f.id));
  const start = badContact && (change.contacts.find((c) => c.id === parentFact?.value) ?? badContact);
  const root: UnwindRoot = start ? { kind: "contact", id: start.id, label: start.label } : { kind: "account", id: account.id, label: `Account ending ${account.last4}` };
  const items: UnwindItem[] = unwind(root, {
    facts: allFacts.filter((f) => f.state !== "closed"), contacts: change.contacts,
    accounts: change.accounts.filter((a) => a.caseId).map((a) => ({ id: a.id, label: `Account ending ${a.last4}`, ownerId: a.ownerId, basedOnContactId: a.id === account.id ? start?.id ?? via : null, factId: a.id === account.id ? accountFact?.id : null })),
    payments: unsafe.map((x) => ({ id: x.id, label: `${usd(x.amountCents)} payment`, accountId: x.accountId, state: x.state, amountCents: x.amountCents })),
  });
  const of = (kind: UnwindItem["kind"]) => [...new Set([...items.filter((x) => x.kind === kind).map((x) => x.id), ...(root.kind === kind ? [root.id] : [])])];
  const at = change.at;
  if (of("fact").length) await d.update(facts).set({ state: "false", validTo: at }).where(and(eq(facts.workspaceId, ws), inArray(facts.id, of("fact"))));
  if (of("contact").length) await d.update(contacts).set({ state: "revoked", validTo: at }).where(and(eq(contacts.workspaceId, ws), inArray(contacts.id, of("contact"))));
  await d.update(accounts).set({ state: "revoked", validTo: at }).where(and(eq(accounts.workspaceId, ws), inArray(accounts.id, [...of("account"), account.id])));
  // The account this one replaced ended at the same moment the false one began, so it comes back.
  // One that was false as well, or was put on file without proof, is skipped: keep walking back to the last good one.
  const made = change.accounts.flatMap((a) => a.caseId ?? []);
  const unproven = new Set(made.length ? (await d.select({ id: cases.id }).from(cases).where(and(eq(cases.workspaceId, ws), inArray(cases.id, made), ne(cases.ruling, "proven")))).map((c) => c.id) : []);
  const bad = new Set([...of("account"), account.id, ...change.accounts.filter((a) => a.caseId && unproven.has(a.caseId)).map((a) => a.id)]);
  let before: AccountRow | undefined = account;
  for (const left = [...change.accounts]; before && bad.has(before.id);) {
    const from: number = Date.parse(before.validFrom), at = left.findIndex((a) => a.id !== account.id && a.state === "revoked" && a.validTo && Date.parse(a.validTo) === from);
    before = at < 0 ? undefined : left.splice(at, 1)[0];
  }
  if (before) {
    await d.update(accounts).set({ state: "on_file", validTo: null }).where(eq(accounts.id, before.id));
    await d.update(facts).set({ state: "active", validTo: null }).where(and(eq(facts.workspaceId, ws), eq(facts.value, before.id), eq(facts.state, "closed")));
  }
  await record(ws, { caseId: p.caseId, actor: "code", type: "unwind", title: `${root.label} is no longer trusted, and neither ${items.length === 1 ? "is the one thing" : `are the ${items.length} things`} that rested on it`, data: { paymentId: p.id, root, items, restoredAccountId: before?.id ?? null } });
  return items.length + 1;
}

/** Stops everything still waiting that shares the account, the sender or the vendor. */
async function freezeLinked(ws: string, p: Payment, sender: string | null, accountIsBad: boolean): Promise<number> {
  const d = await db();
  const [all, mail, live, moving] = await Promise.all([
    d.select().from(cases).where(eq(cases.workspaceId, ws)), d.select({ id: messages.id, from: messages.fromAddr }).from(messages).where(eq(messages.workspaceId, ws)),
    d.select().from(tickets).where(and(eq(tickets.workspaceId, ws), inArray(tickets.state, ["issued", "approved"]))),
    d.select().from(payments).where(and(eq(payments.workspaceId, ws), inArray(payments.state, ["waiting", "sent"]))),
  ]);
  const from = new Map(mail.map((m) => [m.id, m.from.toLowerCase()]));
  const sentBySame = new Set(all.filter((c) => sender && c.messageId && from.get(c.messageId) === sender.toLowerCase()).map((c) => c.id));
  const linked = (x: { caseId: string; vendorId: string; accountId: string }) => x.caseId !== p.caseId && (x.accountId === p.accountId || x.vendorId === p.vendorId || sentBySame.has(x.caseId));

  const waiting = moving.filter((x) => x.state === "waiting" && linked(x)), stopped = live.filter(linked);
  const alsoSent = accountIsBad ? moving.filter((x) => x.state === "sent" && x.id !== p.id && x.accountId === p.accountId) : [];
  if (waiting.length) await d.update(payments).set({ state: "frozen" }).where(inArray(payments.id, waiting.map((x) => x.id)));
  if (alsoSent.length) await d.update(payments).set({ state: "doubted" }).where(inArray(payments.id, alsoSent.map((x) => x.id)));
  await d.update(vendors).set({ status: "frozen" }).where(eq(vendors.id, p.vendorId));
  const held = [...new Set([...waiting, ...stopped].map((x) => x.caseId))];
  await killTickets(ws, [...held, p.caseId]);
  const why = "Frozen, because it is linked to a payment that never arrived.";
  for (const id of held) {
    await updateCase(ws, id, { status: "held", plan: { action: "hold", why, by: "code" } });
    await record(ws, { caseId: id, actor: "code", type: "frozen", title: why, data: { paymentId: p.id } });
  }
  for (const id of [p.caseId, ...alsoSent.map((x) => x.caseId)]) await updateCase(ws, id, { status: "recovering", closedAt: null }, ["paid", "done"]);
  const s = await load(ws, p.caseId);
  await updateCase(ws, p.caseId, { summary: `${s.who} says the ${usd(p.amountCents)} payment never arrived. Payments to them are frozen, and the recall request is ready for the bank.` }, ["recovering"]);
  await record(ws, { caseId: p.caseId, actor: "code", type: "recovery", title: `Froze ${s.who}${held.length ? ` and ${held.length} other waiting ${held.length === 1 ? "payment" : "payments"}` : ""}. The recall request is ready.`, data: { paymentId: p.id, frozenCaseIds: held, alsoDoubted: alsoSent.map((x) => x.id) } });
  return held.length;
}
