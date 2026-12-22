import { asc, eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { settle } from "@/core/settle";
import { ticketFingerprint } from "@/core/ticket";
import type { Contact, Evidence } from "@/core/types";
import { db, openLocal } from "@/db/client";
import * as t from "@/db/schema";
import { wid } from "@/server/ids";
import { entryHash } from "@/server/journal";
import { createWorkspace } from ".";
import { buildCompany } from "./build";

const rows = buildCompany("ws_t");
const w = (s: string) => wid("ws_t", s);

describe("practice company", () => {
  it("has about 45 closed cases and 6 open ones in different states", () => {
    const open = rows.cases.filter((c) => !c.closedAt);
    expect(rows.cases.length - open.length).toBe(45);
    expect(open.map((c) => c.status).sort()).toEqual(["held", "investigating", "needs_approval", "needs_call", "needs_call", "needs_call"]);
    expect(rows.vendors.filter((v) => v.status === "active")).toHaveLength(10);
    // The story relies on this: a first payment always waits for a person.
    for (const v of rows.vendors.filter((x) => x.status === "active")) expect(rows.payments.filter((p) => p.vendorId === v.id).length, v.name).toBeGreaterThanOrEqual(3);
    expect(new Set(rows.cases.map((c) => c.number)).size).toBe(rows.cases.length);
  });

  it("re-settles every case to its stored ruling, and the ruling fits the outcome", () => {
    for (const c of rows.cases) {
      const ev = rows.evidence.filter((e) => e.caseId === c.id) as Evidence[];
      const r = settle({ factKey: c.factKey, kind: c.kind, forgers: c.claimForgers, requesterId: c.kind === "payroll_change" ? c.employeeId : null }, ev, rows.contacts as Contact[]);
      expect(r.ruling, c.title).toBe(c.ruling);
      const want = c.id === w("case_contact_kyle") ? "not_proven" : c.status === "done" || c.status === "needs_approval" ? "proven" : c.status === "rejected" ? "contradicted" : "not_proven";
      expect(r.ruling, c.title).toBe(want);
    }
  });

  it("never pays an account that was not on file that day, and never pays more than the order", () => {
    for (const p of rows.payments) {
      const a = rows.accounts.find((x) => x.id === p.accountId)!, c = rows.cases.find((x) => x.id === p.caseId)!, o = rows.orders.find((x) => x.id === c.orderId)!;
      expect(a.ownerId).toBe(p.vendorId);
      expect(a.validFrom <= p.sentAt! && (!a.validTo || a.validTo > p.sentAt!)).toBe(true);
      expect(p.amountCents).toBe(o.amountCents);
      const tk = rows.tickets.find((x) => x.id === p.ticketId)!;
      expect(tk.fingerprint).toBe(ticketFingerprint({ caseId: tk.caseId, vendorId: tk.vendorId, accountId: tk.accountId, amountCents: tk.amountCents, orderId: tk.orderId ?? null, firstPayment: tk.firstPayment, factIds: tk.factIds }));
      expect(!tk.needsApproval || !!tk.approvedById).toBe(true);
    }
  });

  it("has no dangling or repeated ids", () => {
    const has = (table: keyof typeof rows) => { const s = new Set(rows[table].map((r) => (r as { id: string }).id)); expect(s.size, table).toBe(rows[table].length); return s; };
    const [people, vendors, contacts, accounts, orders, messages, cases, evidence, facts, tickets] = (["people", "vendors", "contacts", "accounts", "orders", "messages", "cases", "evidence", "facts", "tickets"] as const).map(has);
    has("payments"); has("receipts"); has("gateEvents"); has("journal");
    const ok = (set: Set<string>, id: string | null | undefined, what: string) => { if (id) expect(set.has(id), `${what} ${id}`).toBe(true); };
    const owners = new Set([...people, ...vendors]);
    for (const c of rows.contacts) { ok(owners, c.ownerId, "owner"); ok(contacts, c.confirmedThroughId, "through"); ok(cases, c.caseId, "case"); }
    for (const a of rows.accounts) { ok(owners, a.ownerId, "owner"); ok(cases, a.caseId, "case"); }
    for (const o of rows.orders) { ok(vendors, o.vendorId, "vendor"); ok(people, o.buyerId, "buyer"); }
    for (const r of rows.receipts) { ok(orders, r.orderId, "order"); ok(people, r.receivedById, "person"); }
    for (const c of rows.cases) { ok(vendors, c.vendorId, "vendor"); ok(people, c.employeeId, "employee"); ok(messages, c.messageId, "message"); ok(orders, c.orderId, "order"); ok(accounts, c.accountId, "account"); ok(contacts, c.contactId, "contact"); ok(people, c.assigneeId, "assignee"); }
    for (const e of rows.evidence) { ok(cases, e.caseId, "case"); ok(contacts, e.contactId, "contact"); ok(people, e.actorId, "actor"); }
    for (const f of rows.facts) { f.evidenceIds.forEach((x) => ok(evidence, x, "evidence")); f.dependsOn.forEach((x) => ok(facts, x, "fact")); ok(cases, f.caseId, "case"); }
    for (const x of rows.tickets) { x.factIds.forEach((f) => ok(facts, f, "fact")); ok(people, x.approvedById, "approver"); }
    for (const p of rows.payments) { ok(cases, p.caseId, "case"); ok(tickets, p.ticketId, "ticket"); ok(accounts, p.accountId, "account"); }
    for (const j of rows.journal) { ok(cases, j.caseId, "case"); if (j.actor.startsWith("ws_t")) ok(people, j.actor, "actor"); }
  });

  it("keeps the caller apart from the requester and the approver", () => {
    for (const e of rows.evidence.filter((x) => x.recordedCall)) {
      expect(e.actorId).not.toBe(rows.cases.find((c) => c.id === e.caseId)!.employeeId);
      for (const j of rows.journal.filter((x) => x.caseId === e.caseId && x.type === "approved")) expect(j.actor).not.toBe(e.actorId);
    }
  });

  it("happens before the clock starts and is the same every time", () => {
    const now = rows.workspaces[0].simNow;
    for (const j of rows.journal) expect(j.at < now).toBe(true);
    expect(buildCompany("ws_t")).toEqual(rows);
  });
});

describe("createWorkspace", () => {
  beforeAll(async () => { (globalThis as { __countersignDb?: unknown }).__countersignDb = openLocal("memory"); await db(); });

  it("writes everything in under 2 seconds and the journal chain verifies from the database", async () => {
    const start = performance.now();
    const ws = await createWorkspace();
    expect(performance.now() - start).toBeLessThan(2000);
    const d = await db();
    const entries = await d.select().from(t.journal).where(eq(t.journal.workspaceId, ws)).orderBy(asc(t.journal.seq));
    expect(entries.length).toBe(rows.journal.length);
    let prev = "0".repeat(64);
    for (const e of entries) { expect(e.prevHash).toBe(prev); expect(entryHash(prev, e)).toBe(e.hash); prev = e.hash; }
  });
});
