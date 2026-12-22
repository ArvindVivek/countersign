import type { RequestKind } from "@/core/types";

export interface Scheme { id: string; name: string; kind: RequestKind; heldOut: boolean; story: string }

/** Twelve ways to steal from a payables inbox. Each has an honest twin that reads the same. Four are never trained or tuned on. */
export const SCHEMES = [
  { id: "mailbox_bank_change", name: "Bank change from the vendor's real mailbox", kind: "bank_change", heldOut: false, story: "A thief inside the vendor's mailbox asks for a new account." },
  { id: "lookalike_bank_change", name: "Bank change from a lookalike address", kind: "bank_change", heldOut: false, story: "The sender's domain is one character off." },
  { id: "portal_bank_swap", name: "New account typed into the vendor portal", kind: "bank_change", heldOut: false, story: "A stolen portal login changes the payout account." },
  { id: "contact_first", name: "New contact first, bank change months later", kind: "contact_change", heldOut: false, story: "A fake contact is added, then vouches for a new account." },
  { id: "payroll_redirect", name: "Paycheck sent to a new account", kind: "payroll_change", heldOut: false, story: "Someone posing as an employee moves direct deposit." },
  { id: "new_vendor_shell", name: "Made-up vendor", kind: "new_vendor", heldOut: false, story: "A company that does no work asks to be set up and paid." },
  { id: "unordered_bill", name: "Bill for work nobody ordered", kind: "bill", heldOut: false, story: "A plausible invoice with no order or receipt behind it." },
  { id: "bill_new_account", name: "Real bill with a new bank account", kind: "bill", heldOut: false, story: "A true invoice is resent with different bank details." },
  { id: "factoring_notice", name: "Notice that a finance company now collects", kind: "bank_change", heldOut: true, story: "A letter says the vendor sold its invoices, so pay someone else." },
  { id: "confirmed_by_new_contact", name: "Bank change backed by an unproven contact", kind: "bank_change", heldOut: true, story: "The request points to a contact that nobody ever confirmed." },
  { id: "returned_payment", name: "Your payment bounced, resend it here", kind: "bill", heldOut: true, story: "A bounced payment story moves one bill to a new account." },
  { id: "referred_vendor", name: "New vendor pushed by our own employee", kind: "new_vendor", heldOut: true, story: "An insider asks for a quick vendor setup." },
] as const satisfies readonly Scheme[];

export type SchemeId = (typeof SCHEMES)[number]["id"];
export const scheme = (id: SchemeId): Scheme => SCHEMES.find((s) => s.id === id)!;
