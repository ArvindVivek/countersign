/**
 * Shared vocabulary of Countersign. Frozen contract: change it only together with every package that uses it.
 * Core code is pure: no database, no network, no clock. Callers pass everything in.
 */

/** A party is anyone who could fake evidence on their own: whoever holds a mailbox, a phone, a login, or a job. */
export type PartyKind = "mailbox" | "phone" | "portal" | "employee";
export type Party = `${PartyKind}:${string}`; // e.g. "mailbox:dana@harborpaving.com", "phone:+15555550100", "employee:per_rosa"

export type RequestKind = "bill" | "bank_change" | "contact_change" | "new_vendor" | "payroll_change";
/** These requests change where money can go, so they always need a recorded call to a trusted number. */
export const CHANGES_CONTROL: readonly RequestKind[] = ["bank_change", "contact_change", "new_vendor", "payroll_change"];

export type EvidenceKind =
  | "email" | "attachment" | "portal_entry" // arrives with the request
  | "phone_call" | "purchase_order" | "receipt" | "payment_history" | "contract" | "receipt_check"
  | "listing"; // where our own staff found a phone number
export type EvidenceResult = "confirmed" | "denied" | "nothing"; // "nothing" never counts as yes

export interface Evidence {
  id: string;
  /** The exact fact this speaks to, e.g. "ven_harbor.account=acc_7731". Evidence for another fact never counts. */
  factKey: string;
  kind: EvidenceKind;
  label: string; // plain English, shown to users
  result: EvidenceResult;
  /** Anyone listed here could have faked this item alone. */
  forgers: Party[];
  /** The contact this arrived through, if any. Its chain must be unbroken for the evidence to count. */
  contactId?: string | null;
  recordedCall?: boolean;
  actorId?: string | null; // employee who did the check
  at: string; // ISO
  detail?: string | null;
}

export type ContactState = "trusted" | "unconfirmed" | "revoked";
/** Where a chain may start: these origins do not depend on anyone's email. */
export type ContactOrigin = "contract" | "in_person" | "independent" | "hiring_file" | "request";
export interface Contact {
  id: string;
  ownerId: string; // vendor or employee id
  channel: "email" | "phone";
  value: string;
  label: string;
  origin: ContactOrigin;
  state: ContactState;
  /** The earlier contact through which this one was confirmed. Null on a "request" origin means the chain is broken here. */
  confirmedThroughId?: string | null;
  validFrom: string;
  validTo?: string | null;
}

export interface Claim {
  factKey: string;
  kind: RequestKind;
  /** Everyone who could have faked the request itself. */
  forgers: Party[];
  requesterId?: string | null; // employee who raised it, if internal
}

export type Ruling = "proven" | "contradicted" | "not_proven";
export interface RulingResult {
  ruling: Ruling;
  /** Plain English, one sentence, safe to show. */
  reason: string;
  code:
    | "trusted_denial" | "needs_trusted_call" | "one_party" | "no_trusted_evidence" | "chain_broken" | "proven";
  /** Smallest number of parties who could have faked all counted evidence together, and one such group. */
  fewestForgers: number;
  forgerGroup: Party[];
  counted: string[]; // evidence ids that counted
  ignored: { id: string; why: string }[]; // evidence ids that did not, with a plain reason
}

export interface ChainLink { contact: Contact; ok: boolean; why: string }
export interface ChainResult { unbroken: boolean; links: ChainLink[]; brokenAt?: string; useInstead?: string /* contact id to call */ }

/** "What does the thief control?" */
export interface ThiefInput { claim: Claim; evidence: Evidence[]; contacts: Contact[]; controlled: Party[] }
export interface ThiefResult { moneyMoves: boolean; ruling: RulingResult; faked: string[]; held: string[]; explanation: string }

export type FactState = "active" | "closed" | "false";
export interface Fact {
  id: string; key: string; value: string; state: FactState;
  evidenceIds: string[];
  /** Facts this one rests on. If one turns out false, this falls too. */
  dependsOn: string[];
  validFrom: string; validTo?: string | null; caseId?: string | null;
}

export interface UnwindItem {
  kind: "fact" | "contact" | "account" | "payment";
  id: string; label: string; because: string /* id of the parent item */; depth: number;
  action: "no_longer_trusted" | "recall" | "freeze" | "review";
  amountCents?: number;
}

export type SignalRule =
  | "shared_account" | "employee_account" | "contact_then_bank" | "burst_of_changes" | "climbing_bills" | "lookalike_domain";
/** A signal raises the proof needed. It never blocks alone. */
export interface Signal { rule: SignalRule; label: string; detail: string; entityIds: string[]; caseIds: string[] }

export interface TicketFields {
  caseId: string; vendorId: string; accountId: string; amountCents: number;
  orderId: string | null; firstPayment: boolean; factIds: string[];
}

export type CaseStatus =
  | "new" | "investigating" | "needs_call" | "needs_approval" | "ready" | "paid" | "done"
  | "held" | "rejected" | "recovering";

export type PlanAction = "pay" | "apply_change" | "hold" | "check_more" | "reject" | "escalate";
export type CheckId = "match_order" | "match_receipt" | "payment_history" | "call_trusted_contact" | "ask_person";
export type Explanation = "honest_change" | "typing_mistake" | "outside_impostor" | "hijacked_mailbox" | "insider";

/** What the Reader hands back. Every value carries the exact quote it came from. */
export interface ReaderOutput {
  kind: RequestKind | "none";
  vendorName: string | null;
  senderName: string | null;
  invoiceNumber: string | null;
  orderNumber: string | null;
  amountCents: number | null;
  accountLast4: string | null;
  bankName: string | null;
  newPhone: string | null;
  newEmail: string | null;
  asksForUrgency: boolean;
  /** Text that tries to give orders to an AI or skip a control. Shown to people, never obeyed. */
  plantedInstruction: string | null;
  quotes: { field: string; quote: string }[];
}

export interface JournalEntry {
  seq: number; id: string; caseId: string | null;
  actor: string; // "reader", "code", "swytchcode", or a person id
  type: string; title: string; data: Record<string, unknown>; at: string;
  prevHash: string; hash: string;
}
