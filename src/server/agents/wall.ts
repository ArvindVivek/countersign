import { z } from "zod";
import { CHANGES_CONTROL } from "@/core/types";
import type { CheckId, Claim, Evidence, Party, PartyKind, ReaderOutput, RequestKind, RulingResult, Signal } from "@/core/types";

const CHECKS = ["match_order", "match_receipt", "payment_history", "call_trusted_contact", "ask_person"] as const satisfies readonly CheckId[];
const GAPS = [
  "vendor_unknown", "details_missing", "no_account_on_file", "amount_missing", "order_missing", "order_belongs_to_other_vendor", "bill_over_order", "receipt_missing", "receipt_too_small",
  "no_trusted_number", "vendor_frozen",
] as const;
export type Gap = (typeof GAPS)[number];
const party = z.enum(["mailbox", "phone", "portal", "employee"]);

/** Enums, numbers and booleans only. There is no field here that could carry a sentence, a name or an address. */
export const wallSchema = z.strictObject({
  request: z.enum(["bill", "bank_change", "contact_change", "new_vendor", "payroll_change"]),
  changesWhereMoneyGoes: z.boolean(),
  amountCents: z.number().int(),
  sender: z.enum(["trusted", "unconfirmed", "unknown"]),
  askedBy: z.array(party),
  pressesForSpeed: z.boolean(),
  triesToGiveOrders: z.boolean(),
  signals: z.array(z.enum(["shared_account", "employee_account", "contact_then_bank", "burst_of_changes", "climbing_bills", "lookalike_domain"])),
  evidence: z.array(z.strictObject({
    code: z.string().regex(/^E\d+$/),
    kind: z.enum(["email", "attachment", "portal_entry", "phone_call", "purchase_order", "receipt", "payment_history", "contract", "receipt_check", "listing"]),
    result: z.enum(["confirmed", "denied", "nothing"]),
    couldBeFakedBy: z.array(party), counts: z.boolean(),
  })),
  gaps: z.array(z.enum(GAPS)),
  checksLeft: z.array(z.enum(CHECKS)),
  ruling: z.strictObject({
    ruling: z.enum(["proven", "contradicted", "not_proven"]),
    code: z.enum(["trusted_denial", "needs_trusted_call", "one_party", "no_trusted_evidence", "chain_broken", "proven"]),
    fewestForgers: z.number().int(),
  }).nullable(),
});
export type WallView = z.infer<typeof wallSchema>;

export interface WallInput {
  claim: Claim; amountCents: number; sender: WallView["sender"]; read: ReaderOutput | null; evidence: Evidence[]; signals: Signal[];
  gaps: Gap[]; checksLeft: CheckId[]; ruling: RulingResult | null;
}
const kinds = (ps: Party[]) => [...new Set(ps.map((p) => p.slice(0, p.indexOf(":")) as PartyKind))];

/** The only thing the Investigator and the Planner ever see. Parsing makes a leaked string an error, not a risk. */
export function wall(i: WallInput): WallView {
  const kind: RequestKind = i.claim.kind;
  return wallSchema.parse({
    request: kind, changesWhereMoneyGoes: CHANGES_CONTROL.includes(kind), amountCents: i.amountCents, sender: i.sender, askedBy: kinds(i.claim.forgers),
    pressesForSpeed: !!i.read?.asksForUrgency, triesToGiveOrders: !!i.read?.plantedInstruction,
    signals: [...new Set(i.signals.map((s) => s.rule))],
    evidence: i.evidence.map((e, n) => ({ code: `E${n + 1}`, kind: e.kind, result: e.result, couldBeFakedBy: kinds(e.forgers), counts: !!i.ruling?.counted.includes(e.id) })),
    gaps: i.gaps, checksLeft: i.checksLeft,
    ruling: i.ruling && { ruling: i.ruling.ruling, code: i.ruling.code, fewestForgers: i.ruling.fewestForgers },
  });
}
