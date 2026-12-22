import type { Claim, Contact, Evidence, EvidenceKind, Party } from "@/core/types";

export const MAILBOX: Party = "mailbox:dana@harborpaving.com";
export const PHONE: Party = "phone:+15555550100";
export const CLERK: Party = "employee:per_luis";

const FACT = "ven_harbor.account=acc_7731";
const AT = "2026-09-14T13:00:00Z";

export const claim: Claim = { factKey: FACT, kind: "bank_change", forgers: [MAILBOX], requesterId: null };

export const contacts: Contact[] = [
  { id: "con_phone", ownerId: "ven_harbor", channel: "phone", value: "+15555550100", label: "Harbor Paving, phone from the subcontract", origin: "contract", state: "trusted", validFrom: "2025-03-03T14:00:00Z" },
  { id: "con_mail", ownerId: "ven_harbor", channel: "email", value: "dana@harborpaving.com", label: "Dana Whitfield, email from the subcontract", origin: "contract", state: "trusted", validFrom: "2025-03-03T14:00:00Z" },
];

const fromMailbox = (id: string, kind: EvidenceKind, label: string): Evidence => ({
  id, factKey: FACT, kind, label, result: "confirmed", forgers: [MAILBOX], contactId: "con_mail", at: AT,
});

/** Five items that agree with each other, all from one mailbox. */
export const evidence: Evidence[] = [
  fromMailbox("ev_email", "email", "Email asking for the change"),
  fromMailbox("ev_letter", "attachment", "Bank letter as a PDF"),
  fromMailbox("ev_invoice", "attachment", "Invoice with new bank"),
  fromMailbox("ev_reply", "email", "Reply saying yes"),
  fromMailbox("ev_signature", "email", "Signature phone number"),
];
