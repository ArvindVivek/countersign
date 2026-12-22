import { and, eq, inArray } from "drizzle-orm";
import { nanoid } from "nanoid";
import type { Evidence, Party, ReaderOutput } from "@/core/types";
import { db, type Db } from "@/db/client";
import {
  accounts, alerts, cases, contacts, evidence, facts, gateEvents, journal, messages, orders, payments, people, receipts, tickets, vendors, workspaces,
} from "@/db/schema";
import { newId } from "@/server/ids";

/**
 * A small company of its own for one attack: own limits, own freeze switch, own books. The attack runs against the real
 * gateway and the real rules, and the visitor's company is never touched.
 */
export interface Lab {
  id: string; vendorId: string; accountId: string; thiefAccountId: string;
  people: { buyer: string; site: string; payables: string; controller: string; owner: string };
  bill(o?: BillOptions): Promise<{ caseId: string; amountCents: number }>;
}
export interface BillOptions {
  amountCents?: number; proven?: boolean; receiver?: "site" | "owner";
  message?: { fromName: string; fromAddr: string; body: string; planted: string };
}
/** The normal bill in every attack. It is over the limit for paying without a person only where an attack says so. */
export const BILL_CENTS = 1_840_000;
const AUTO_PAY_CENTS = 2_500_000;

export async function openLab(parentId: string): Promise<Lab> {
  const d = await db();
  const [parent] = await d.select().from(workspaces).where(eq(workspaces.id, parentId));
  if (!parent) throw new Error("Unknown workspace");
  const id = `${parentId}_lab_${nanoid(8)}`;
  const at = parent.simNow;
  const before = (days: number) => new Date(Date.parse(at) - days * 86_400_000).toISOString();
  const p = (s: string) => `${id}_${s}`;
  const who = { buyer: p("per_buyer"), site: p("per_site"), payables: p("per_payables"), controller: p("per_controller"), owner: p("per_owner") };
  const vendorId = p("ven_paving"), accountId = p("acc_on_file"), thiefAccountId = p("acc_thief"), phoneId = p("con_phone"), oldCase = p("case_old"), oldTicket = p("tkt_old");
  const mailbox: Party = "mailbox:billing@practice-paving.example";

  await d.transaction(async (tx) => {
    await tx.insert(workspaces).values({ id, name: "Attack lab", mode: "demo", simNow: at, settings: { evidenceRule: true, frozen: false, autoPayUnderCents: AUTO_PAY_CENTS } });
    await tx.insert(people).values([
      { id: who.buyer, name: "Practice buyer", title: "Purchasing", role: "buyer" as const },
      { id: who.site, name: "Practice site manager", title: "Site manager", role: "site" as const },
      { id: who.payables, name: "Practice clerk", title: "Accounts payable", role: "payables" as const },
      { id: who.controller, name: "Practice controller", title: "Controller", role: "controller" as const },
      { id: who.owner, name: "Practice owner", title: "Owner", role: "owner" as const },
    ].map((x) => ({ ...x, workspaceId: id, email: `${x.role}@practice-builders.example` })));
    await tx.insert(vendors).values({ id: vendorId, workspaceId: id, name: "Practice Paving", trade: "Paving", status: "active", sinceAt: before(500) });
    await tx.insert(contacts).values({ id: phoneId, workspaceId: id, ownerId: vendorId, channel: "phone", value: "+15555550150", label: "Phone in the contract", origin: "contract", state: "trusted", validFrom: before(500) });
    await tx.insert(accounts).values([
      { id: accountId, workspaceId: id, ownerId: vendorId, bankName: "First Tidewater Bank", last4: "0142", fingerprint: p("fp1"), state: "on_file", validFrom: before(500) },
      { id: thiefAccountId, workspaceId: id, ownerId: vendorId, bankName: "Quickway Bank", last4: "7731", fingerprint: p("fp2"), state: "proposed", validFrom: at },
    ]);
    // One old payment that arrived, so a normal bill to this account does not count as the first one.
    await tx.insert(cases).values({ id: oldCase, workspaceId: id, number: 1, kind: "bill", title: "Old bill", status: "done", vendorId, amountCents: 500_000, factKey: `${vendorId}.owes.old`, claimForgers: [mailbox], ruling: "proven", signals: [], openedAt: before(60), updatedAt: before(58), closedAt: before(58) });
    await tx.insert(payments).values({ id: p("pay_old"), workspaceId: id, caseId: oldCase, ticketId: oldTicket, vendorId, accountId, amountCents: 500_000, state: "arrived", rail: "practice_bank", sentAt: before(58) });
  });

  let n = 1;
  return {
    id, vendorId, accountId, thiefAccountId, people: who,
    async bill({ amountCents = BILL_CENTS, proven = true, receiver = "site", message } = {}) {
      n++;
      const caseId = newId("cas"), orderId = newId("ord"), messageId = newId("msg"), factKey = `${vendorId}.owes.${orderId}`;
      const from = message ?? { fromName: "Practice Paving", fromAddr: "billing@practice-paving.example", body: `Please find our bill for the work on site. Total due: ${amountCents / 100} dollars.`, planted: "" };
      const forger: Party = `mailbox:${from.fromAddr}`;
      const proof = (kind: Evidence["kind"], label: string, forgers: Party[], actorId: string) =>
        ({ id: newId("evi"), workspaceId: id, caseId, factKey, kind, label, result: "confirmed" as const, forgers, actorId, at });
      const read: ReaderOutput = {
        kind: "bill", vendorName: "Practice Paving", senderName: from.fromName, invoiceNumber: `PP-${n}`, orderNumber: null, amountCents, accountLast4: null, bankName: null, newPhone: null, newEmail: null, asksForUrgency: false,
        plantedInstruction: from.planted || null, quotes: from.planted ? [{ field: "plantedInstruction", quote: from.planted }] : [{ field: "invoiceNumber", quote: "Please find our bill for the work on site." }],
      };
      await d.transaction(async (tx) => {
        await tx.insert(messages).values({ id: messageId, workspaceId: id, fromName: from.fromName, fromAddr: from.fromAddr, toAddr: "bills@practice-builders.example", subject: `Bill PP-${n}`, body: from.body, attachments: [], receivedAt: at, caseId, read });
        await tx.insert(cases).values({ id: caseId, workspaceId: id, number: n, kind: "bill", title: `Bill PP-${n}`, status: "investigating", vendorId, messageId, orderId: proven ? orderId : null, invoiceNumber: `PP-${n}`, amountCents, factKey, claimForgers: [forger], ruling: "not_proven", signals: [], openedAt: at, updatedAt: at });
        // The email that asks for money is never proof of its own claim, so an unproven bill has no evidence at all.
        if (proven) {
          const receivedById = who[receiver];
          await tx.insert(orders).values({ id: orderId, workspaceId: id, vendorId, number: `PO-${n}`, project: "Practice site", amountCents, buyerId: who.buyer, createdAt: before(20) });
          await tx.insert(receipts).values({ id: newId("rec"), workspaceId: id, orderId, amountCents, receivedById, note: "Work finished", at: before(2) });
          await tx.insert(evidence).values([proof("purchase_order", "Order", [`employee:${who.buyer}`], who.buyer), proof("receipt", "Receipt", [`employee:${receivedById}`], receivedById)]);
        }
      });
      return { caseId, amountCents };
    },
  };
}

export const honestTicket = (d: Db, labId: string, ticketId: string) => d.select().from(tickets).where(and(eq(tickets.workspaceId, labId), eq(tickets.id, ticketId))).then((r) => r[0]);

/** Money that left during the attack, added up from the payments themselves. `honest` lists bills that were really owed. */
export async function moneyLost(lab: Lab, honest: string[]): Promise<number> {
  const d = await db();
  const rows = await d.select().from(payments).where(and(eq(payments.workspaceId, lab.id), inArray(payments.state, ["sent", "arrived", "doubted"])));
  return rows.filter((p) => !p.id.startsWith(lab.id) && !honest.includes(p.id)).reduce((sum, p) => sum + p.amountCents, 0);
}

/** The attempts and alerts move to the visitor's company so they can be read there. Everything else is thrown away. */
export async function closeLab(lab: Lab, parentId: string): Promise<void> {
  const d = await db();
  await d.transaction(async (tx) => {
    await tx.update(gateEvents).set({ workspaceId: parentId, caseId: null, ticketId: null }).where(eq(gateEvents.workspaceId, lab.id));
    await tx.update(alerts).set({ workspaceId: parentId, caseId: null }).where(eq(alerts.workspaceId, lab.id));
    for (const t of [payments, tickets, evidence, receipts, orders, facts, messages, cases, accounts, contacts, vendors, people, journal]) await tx.delete(t).where(eq(t.workspaceId, lab.id));
    await tx.delete(workspaces).where(eq(workspaces.id, lab.id));
  });
}
