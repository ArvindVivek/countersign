/** Frozen service contracts between packages. Types only. Each interface names the file that implements it. */
import type {
  CaseStatus, ChainResult, Claim, Contact, Evidence, Fact, JournalEntry, Party, PlanAction, ReaderOutput, RequestKind,
  Ruling, RulingResult, Signal, TicketFields, UnwindItem,
} from "@/core/types";

/* ---------- gateway: the only way out to money and mail (src/server/gateway/index.ts) ---------- */
export type GateLayer = "swytchcode" | "verifier" | "local_policy";
export interface GateResult<T = unknown> {
  decision: "allowed" | "blocked" | "error"; layer: GateLayer; ruleId: string | null;
  /** Plain English. Never a raw stack or provider error. */
  message: string; data?: T; gateEventId: string;
}
export interface ExecuteRequest {
  ticketId: string; vendorId: string; accountId: string; amountCents: number;
  /** Present once a person approved the exact card. */
  approvalId?: string | null;
}
export interface GateContext { workspaceId: string; caseId?: string | null; attack?: string | null }
export interface Gateway {
  kind: "swytchcode" | "local";
  createTicket(ctx: GateContext, input: { caseId: string }): Promise<GateResult<{ ticketId: string }>>;
  execute(ctx: GateContext, req: ExecuteRequest): Promise<GateResult<{ paymentId: string }>>;
  /** Any other tool the agent tries. Used by the attack lab to prove that unlisted tools are refused. */
  tryTool(ctx: GateContext, tool: string, args: Record<string, unknown>): Promise<GateResult>;
}
// export function gateway(): Gateway;   // picks by env GATEWAY=swytchcode|local (default local)

/** Rows 'issued' by the verifier itself, never by the agent (src/server/gateway/verifier.ts). */
export interface Verifier {
  issueTicket(workspaceId: string, caseId: string): Promise<{ ok: true; ticketId: string; fields: TicketFields } | { ok: false; ruleId: string; message: string }>;
  approve(workspaceId: string, ticketId: string, approverId: string, cardFingerprint: string): Promise<{ ok: true; approvalId: string } | { ok: false; ruleId: string; message: string }>;
  execute(workspaceId: string, req: ExecuteRequest): Promise<{ ok: true; paymentId: string } | { ok: false; ruleId: string; message: string }>;
  /** Tries a payment that is still waiting at the bank once more. It carries the same bank key, so it cannot pay twice. */
  release(workspaceId: string, paymentId: string): Promise<{ ok: true; paymentId: string } | { ok: false; ruleId: string; message: string }>;
}

/* ---------- engine (src/server/engine/index.ts) ---------- */
export interface NewMessage {
  channel?: "email" | "portal"; fromName: string; fromAddr: string; subject: string; body: string;
  attachments?: { name: string; text: string }[]; receivedAt?: string; gmailId?: string | null;
  /** False when the mail service could not confirm the sending address. Left out for practice email. */
  senderVerified?: boolean | null;
}
export interface Engine {
  /** Stores the message, runs the graph until it needs a person or finishes. caseId is null for mail that asks for nothing. */
  ingestMessage(workspaceId: string, msg: NewMessage): Promise<{ messageId: string; caseId: string | null }>;
  /** Runs or resumes the graph from what the database says. Safe to call twice. */
  runCase(workspaceId: string, caseId: string): Promise<void>;
  /** A person records a call to a contact. The caller may not be the requester or later the approver. A number our staff added needs `checkedSource`: the caller looked it up there too. */
  logCall(workspaceId: string, input: { caseId: string; contactId: string; callerId: string; outcome: "confirmed" | "denied" | "no_answer"; note?: string; checkedSource?: boolean }): Promise<ActionResult>;
  /** Staff add a number they found themselves, when there is none we trust. Someone else has to make the call. */
  addNumber(workspaceId: string, input: { caseId: string; personId: string; phone: string; source: PhoneSource; where?: string }): Promise<ActionResult>;
  approveTicket(workspaceId: string, input: { caseId: string; approverId: string; cardFingerprint: string }): Promise<ActionResult>;
  rejectCase(workspaceId: string, input: { caseId: string; personId: string; note?: string }): Promise<ActionResult>;
  /** The vendor says the money arrived, or never came. "missing" starts recovery: freeze, recall packet, unwind. */
  receiptCheck(workspaceId: string, input: { paymentId: string; personId: string; outcome: "arrived" | "missing"; note?: string }): Promise<ActionResult>;
}
/** Where staff found a phone number. */
export type PhoneSource = "license_list" | "directory" | "contract" | "in_person";
export type ActionResult = { ok: true; message: string } | { ok: false; message: string };

/* ---------- journal (src/server/journal.ts, already written) ---------- */
export type Record_ = (workspaceId: string, e: { caseId?: string | null; actor: string; type: string; title: string; data?: Record<string, unknown> }) => Promise<void>;

/* ---------- read models for the screens (src/server/queries.ts) ---------- */
export interface PersonView { id: string; name: string; title: string; role: string; hue: number }
export interface ShellView {
  workspace: { id: string; name: string; mode: "demo" | "live"; simNow: string; storyStep: number; frozen: boolean; evidenceRule: boolean };
  people: PersonView[]; actingAs: PersonView;
  counts: { needsYou: number; open: number; blocked: number; watching: number };
  gateway: "swytchcode" | "local"; reader: "live" | "auto" | "recorded";
  /** The real mailbox this company can read, or null. */
  mailbox: string | null;
}
export interface CaseRow {
  id: string; number: number; kind: RequestKind; title: string; vendorName: string; status: CaseStatus; ruling: Ruling;
  amountCents: number; signalCount: number; assignee: PersonView | null; openedAt: string; updatedAt: string; nextStep: string;
}
export interface AccountView { id: string; bankName: string; last4: string; state: "on_file" | "proposed" | "rejected" | "revoked"; since: string; timesPaid: number }
/** The approval card: a rehearsal on a copy of the books, never the agent's or the sender's description. */
export interface CardView {
  headline: string; fingerprint: string | null; canApprove: boolean; whyNot: string | null;
  goesTo: { account: AccountView; isNew: boolean; onFile: AccountView | null } | null;
  proven: { text: string; by: string }[]; missing: string[]; senderClaims: string | null; whoCouldFake: string;
  changes: { label: string; before: string; after: string }[];
}
export interface CaseView {
  row: CaseRow; summary: string | null; plan: { action: PlanAction; why: string; by: "planner" | "code" } | null;
  message: { id: string; channel: "email" | "portal"; fromName: string; fromAddr: string; subject: string; body: string; receivedAt: string; attachments: { name: string; text: string }[]; read: ReaderOutput | null } | null;
  claim: Claim; evidence: Evidence[]; contacts: Contact[]; ruling: RulingResult; chain: ChainResult | null;
  signals: Signal[]; card: CardView | null; callContact: Contact | null; phoneInMessage: string | null;
  parties: { party: Party; name: string; kindLabel: string }[]; // every party on screen with a human name
  timeline: JournalEntry[]; gate: GateEventView[];
  payment: PaymentRow | null;
  /** Other requests that came out of the same email, such as the bill behind a bank change. */
  related: { number: number; kind: RequestKind; title: string; status: CaseStatus; paid: { amountCents: number; last4: string } | null }[];
  duplicateOf: number | null; // the paid request this bill repeats
}
export interface GateEventView {
  id: string; tool: string; decision: "allowed" | "blocked" | "error"; layer: GateLayer; ruleId: string | null; message: string;
  args: Record<string, unknown>; attack: string | null; at: string; caseId: string | null; caseNumber: number | null;
  alert: { id: string; state: "sent" | "outbox" | "failed"; toAddr: string; subject: string; body: string } | null;
}
export interface VendorRow { id: string; name: string; trade: string; status: "active" | "pending" | "frozen"; since: string; paidCents: number; openCases: number; chainOk: boolean; account: AccountView | null }
export interface VendorView { row: VendorRow; contacts: Contact[]; chains: { contactId: string; chain: ChainResult }[]; accounts: AccountView[]; facts: (Fact & { validNow: boolean })[]; cases: CaseRow[]; payments: PaymentRow[] }
export interface PaymentRow {
  id: string; caseId: string; caseNumber: number; vendorName: string; amountCents: number; accountLast4: string;
  state: "waiting" | "sent" | "arrived" | "doubted" | "recalled" | "frozen"; rail: "stripe_sandbox" | "practice_bank";
  externalId: string | null; sentAt: string | null; checkDueAt: string | null;
}
export interface RecoveryView {
  payment: PaymentRow; doubtedAt: string; deadlineAt: string /* 72 hours after sending */; unwind: UnwindItem[];
  packet: { title: string; lines: { label: string; value: string }[]; timeline: { at: string; text: string }[]; text: string };
}
export interface MapView {
  nodes: { id: string; kind: "vendor" | "employee" | "account" | "phone" | "mailbox" | "domain"; label: string; sub: string; tone: "ok" | "watch" | "bad" }[];
  edges: { from: string; to: string; label: string; tone: "ok" | "watch" | "bad"; since: string }[];
  signals: Signal[];
}
export interface JournalView { entries: JournalEntry[]; intact: boolean; brokenAtSeq: number | null; total: number }
export interface PolicyView { id: string; title: string; plain: string; rule: string /* pretty JSON */; layer: "swytchcode" | "verifier"; blockedCount: number }
export interface StoryStep { index: number; title: string; cta: string }
export interface StoryView { step: number; steps: StoryStep[]; marks: { approval: number | null; change: number | null; unproven: number | null; lost: string | null } }
export interface AttackDef { id: string; name: string; asks: string /* sponsor's question */; tries: string; expect: string; stoppedBy: string }
export interface AttackRun { attackId: string; passed: boolean; steps: { label: string; result: GateResult }[]; summary: string; dollarsAttempted: number; dollarsLost: number }
/** One thing that happened, with enough to draw it. Read from the journal and the gateway's own list (src/server/live.ts). */
export interface LiveCall {
  callerName: string; calleeName: string; number: string; vendorName: string; kind: RequestKind | "receipt"; outcome: "confirmed" | "denied" | "no_answer";
  trusted: boolean; last4: string | null; amountCents: number;
}
export interface LiveEvent {
  id: string; seq: number | null; actor: string; type: string; title: string; caseNumber: number | null; caseTitle: string | null;
  at?: string;
  person?: { name: string; hue: number };
  mail?: { fromName: string; fromAddr: string; subject: string; body: string; read: ReaderOutput | null };
  /** Only in a practice company, where calls are simulated. */
  call?: LiveCall;
  ruling?: { ruling: Ruling; have: number; parties: Party[]; reason: string };
  money?: { cents: number; bankName: string; last4: string };
  unwind?: { root: string; items: { label: string; kind: UnwindItem["kind"] }[] };
  gate?: { tool: string; decision: GateResult["decision"]; layer: GateLayer; message: string; attack: string | null };
}
/** `seq` is the newest journal entry, so the next question can start after it. */
export interface LiveReply { seq: number; events: LiveEvent[]; gate: LiveEvent[] }
export interface AgentStats { id: string; jobs: number; last: { title: string; at: string } | null; model: string | null; mode: "live" | "recorded" | "rules" | null }
/** Read from bench/results/latest.json. Null until a real run exists; the screen then says so. */
export interface BenchView {
  ranAt: string; command: string;
  arms: { id: string; name: string; what: string; attackCents: number; lostCents: number; fraudsTried: number; fraudsPaid: number; honestBills: number; honestPaid: number; peopleSteps: number }[];
  byScheme: { scheme: string; heldOut: boolean; arms: Record<string, { tried: number; paid: number }> }[];
  reader: { name: string; rows: number; wholeRight: number; fieldAccuracy: number; kindAccuracy: number; plantedCaught: number; falseAlarms: number; msPerEmail: number; note: string }[];
}
