import { bigserial, boolean, index, integer, jsonb, pgSchema, text, timestamp } from "drizzle-orm/pg-core";
import type {
  CaseStatus, ContactOrigin, ContactState, EvidenceKind, EvidenceResult, FactState, Party, PlanAction, ReaderOutput,
  RequestKind, Ruling, RulingResult, Signal,
} from "@/core/types";

/** One schema per app, so the hosted database can be shared safely. Money is integer cents. Ids are prefixed text. */
export const app = pgSchema("countersign");
const id = () => text("id").primaryKey();
const ws = () => text("workspace_id").notNull();
const ts = (n: string) => timestamp(n, { withTimezone: true, mode: "string" });

export const workspaces = app.table("workspaces", {
  id: id(), name: text("name").notNull(),
  mode: text("mode").$type<"demo" | "live">().notNull().default("demo"),
  /** The workspace runs on its own clock, so a four-month scheme can be replayed in a minute. */
  simNow: ts("sim_now").notNull(),
  storyStep: integer("story_step").notNull().default(0),
  settings: jsonb("settings").$type<{ evidenceRule: boolean; frozen: boolean; autoPayUnderCents: number }>().notNull(),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const people = app.table("people", {
  id: id(), workspaceId: ws(), name: text("name").notNull(), title: text("title").notNull(),
  role: text("role").$type<"controller" | "payables" | "buyer" | "site" | "payroll" | "owner">().notNull(),
  email: text("email").notNull(), hue: integer("hue").notNull().default(220),
}, (t) => [index("people_ws").on(t.workspaceId)]);

export const vendors = app.table("vendors", {
  id: id(), workspaceId: ws(), name: text("name").notNull(), trade: text("trade").notNull(),
  status: text("status").$type<"active" | "pending" | "frozen">().notNull().default("active"),
  sinceAt: ts("since_at").notNull(),
}, (t) => [index("vendors_ws").on(t.workspaceId)]);

export const contacts = app.table("contacts", {
  id: id(), workspaceId: ws(), ownerId: text("owner_id").notNull(),
  channel: text("channel").$type<"email" | "phone">().notNull(), value: text("value").notNull(), label: text("label").notNull(),
  origin: text("origin").$type<ContactOrigin>().notNull(), state: text("state").$type<ContactState>().notNull(),
  confirmedThroughId: text("confirmed_through_id"), caseId: text("case_id"),
  validFrom: ts("valid_from").notNull(), validTo: ts("valid_to"),
}, (t) => [index("contacts_ws").on(t.workspaceId, t.ownerId)]);

export const accounts = app.table("accounts", {
  id: id(), workspaceId: ws(), ownerId: text("owner_id").notNull(), // vendor or employee
  bankName: text("bank_name").notNull(), last4: text("last4").notNull(),
  /** Stable fingerprint of the full number. The full number is never stored. */
  fingerprint: text("fingerprint").notNull(),
  state: text("state").$type<"on_file" | "proposed" | "rejected" | "revoked">().notNull(),
  stripeAccountId: text("stripe_account_id"), caseId: text("case_id"),
  validFrom: ts("valid_from").notNull(), validTo: ts("valid_to"),
}, (t) => [index("accounts_ws").on(t.workspaceId, t.ownerId)]);

export const orders = app.table("orders", {
  id: id(), workspaceId: ws(), vendorId: text("vendor_id").notNull(), number: text("number").notNull(),
  project: text("project").notNull(), amountCents: integer("amount_cents").notNull(), buyerId: text("buyer_id").notNull(),
  createdAt: ts("created_at").notNull(),
}, (t) => [index("orders_ws").on(t.workspaceId, t.number)]);

export const receipts = app.table("receipts", {
  id: id(), workspaceId: ws(), orderId: text("order_id").notNull(), amountCents: integer("amount_cents").notNull(),
  receivedById: text("received_by_id").notNull(), note: text("note").notNull(), at: ts("at").notNull(),
}, (t) => [index("receipts_ws").on(t.workspaceId, t.orderId)]);

export const messages = app.table("messages", {
  id: id(), workspaceId: ws(), channel: text("channel").$type<"email" | "portal">().notNull().default("email"),
  fromName: text("from_name").notNull(), fromAddr: text("from_addr").notNull(), toAddr: text("to_addr").notNull(),
  subject: text("subject").notNull(), body: text("body").notNull(),
  attachments: jsonb("attachments").$type<{ name: string; text: string }[]>().notNull(),
  receivedAt: ts("received_at").notNull(), gmailId: text("gmail_id"), caseId: text("case_id"),
  read: jsonb("read").$type<ReaderOutput>(),
  /** Did the mail service vouch for the sending address? Null for practice email, which never went through one. */
  senderVerified: boolean("sender_verified"),
}, (t) => [index("messages_ws").on(t.workspaceId, t.receivedAt)]);

export const cases = app.table("cases", {
  id: id(), workspaceId: ws(), number: integer("number").notNull(), kind: text("kind").$type<RequestKind>().notNull(),
  title: text("title").notNull(), status: text("status").$type<CaseStatus>().notNull(),
  vendorId: text("vendor_id"), employeeId: text("employee_id"), // whose money it is
  messageId: text("message_id"), orderId: text("order_id"), invoiceNumber: text("invoice_number"),
  accountId: text("account_id"), contactId: text("contact_id"), // the proposed account or contact
  amountCents: integer("amount_cents").notNull().default(0),
  factKey: text("fact_key").notNull(), claimForgers: jsonb("claim_forgers").$type<Party[]>().notNull(),
  ruling: text("ruling").$type<Ruling>().notNull().default("not_proven"), rulingDetail: jsonb("ruling_detail").$type<RulingResult>(),
  plan: jsonb("plan").$type<{ action: PlanAction; why: string; by: "planner" | "code" }>(),
  summary: text("summary"), signals: jsonb("signals").$type<Signal[]>().notNull(),
  assigneeId: text("assignee_id"), openedAt: ts("opened_at").notNull(), updatedAt: ts("updated_at").notNull(), closedAt: ts("closed_at"),
}, (t) => [index("cases_ws").on(t.workspaceId, t.status)]);

export const evidence = app.table("evidence", {
  id: id(), workspaceId: ws(), caseId: text("case_id").notNull(), factKey: text("fact_key").notNull(),
  kind: text("kind").$type<EvidenceKind>().notNull(), label: text("label").notNull(),
  result: text("result").$type<EvidenceResult>().notNull(), forgers: jsonb("forgers").$type<Party[]>().notNull(),
  contactId: text("contact_id"), recordedCall: boolean("recorded_call").notNull().default(false),
  actorId: text("actor_id"), at: ts("at").notNull(), detail: text("detail"),
}, (t) => [index("evidence_ws").on(t.workspaceId, t.caseId)]);

export const facts = app.table("facts", {
  id: id(), workspaceId: ws(), key: text("key").notNull(), value: text("value").notNull(),
  state: text("state").$type<FactState>().notNull(), evidenceIds: jsonb("evidence_ids").$type<string[]>().notNull(),
  dependsOn: jsonb("depends_on").$type<string[]>().notNull(), caseId: text("case_id"),
  validFrom: ts("valid_from").notNull(), validTo: ts("valid_to"),
}, (t) => [index("facts_ws").on(t.workspaceId, t.key)]);

export const tickets = app.table("tickets", {
  id: id(), workspaceId: ws(), caseId: text("case_id").notNull(), vendorId: text("vendor_id").notNull(),
  accountId: text("account_id").notNull(), amountCents: integer("amount_cents").notNull(), orderId: text("order_id"),
  firstPayment: boolean("first_payment").notNull(), factIds: jsonb("fact_ids").$type<string[]>().notNull(),
  fingerprint: text("fingerprint").notNull(), needsApproval: boolean("needs_approval").notNull(),
  approvalId: text("approval_id"), approvedById: text("approved_by_id"), approvedAt: ts("approved_at"),
  state: text("state").$type<"issued" | "approved" | "used" | "dead">().notNull(), createdAt: ts("created_at").notNull(),
}, (t) => [index("tickets_ws").on(t.workspaceId, t.caseId)]);

export const payments = app.table("payments", {
  id: id(), workspaceId: ws(), caseId: text("case_id").notNull(), ticketId: text("ticket_id").notNull(),
  vendorId: text("vendor_id").notNull(), accountId: text("account_id").notNull(), amountCents: integer("amount_cents").notNull(),
  state: text("state").$type<"waiting" | "sent" | "arrived" | "doubted" | "recalled" | "frozen">().notNull(),
  rail: text("rail").$type<"stripe_sandbox" | "practice_bank">().notNull(), externalId: text("external_id"), payoutId: text("payout_id"),
  sentAt: ts("sent_at"), checkDueAt: ts("check_due_at"),
}, (t) => [index("payments_ws").on(t.workspaceId, t.caseId)]);

/** Every call the agent tried, and which layer let it through or stopped it. */
export const gateEvents = app.table("gate_events", {
  id: id(), workspaceId: ws(), caseId: text("case_id"), ticketId: text("ticket_id"), tool: text("tool").notNull(),
  decision: text("decision").$type<"allowed" | "blocked" | "error">().notNull(),
  layer: text("layer").$type<"swytchcode" | "verifier" | "local_policy">().notNull(),
  ruleId: text("rule_id"), message: text("message").notNull(), args: jsonb("args").$type<Record<string, unknown>>().notNull(),
  attack: text("attack"), at: ts("at").notNull(),
}, (t) => [index("gate_ws").on(t.workspaceId, t.at)]);

export const alerts = app.table("alerts", {
  id: id(), workspaceId: ws(), gateEventId: text("gate_event_id"), caseId: text("case_id"),
  toAddr: text("to_addr").notNull(), subject: text("subject").notNull(), body: text("body").notNull(),
  state: text("state").$type<"sent" | "outbox" | "failed">().notNull(), externalId: text("external_id"), at: ts("at").notNull(),
}, (t) => [index("alerts_ws").on(t.workspaceId, t.at)]);

export const journal = app.table("journal", {
  seq: bigserial("seq", { mode: "number" }).primaryKey(), id: text("id").notNull(), workspaceId: ws(), caseId: text("case_id"),
  actor: text("actor").notNull(), type: text("type").notNull(), title: text("title").notNull(),
  data: jsonb("data").$type<Record<string, unknown>>().notNull(), at: ts("at").notNull(),
  prevHash: text("prev_hash").notNull(), hash: text("hash").notNull(),
}, (t) => [index("journal_ws").on(t.workspaceId, t.seq)]);

export const modelCalls = app.table("model_calls", {
  id: id(), workspaceId: ws(), caseId: text("case_id"), agent: text("agent").notNull(), model: text("model").notNull(),
  mode: text("mode").$type<"live" | "recorded" | "rules">().notNull(), inputTokens: integer("input_tokens").notNull(),
  outputTokens: integer("output_tokens").notNull(), ms: integer("ms").notNull(), at: ts("at").notNull().defaultNow(),
}, (t) => [index("model_calls_ws").on(t.workspaceId, t.at)]);
