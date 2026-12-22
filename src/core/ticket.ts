import { createHash } from "node:crypto";
import type { TicketFields } from "./types";

/** Fact order does not matter, so the same ticket always has the same fingerprint. */
export function ticketFingerprint(f: TicketFields): string {
  const stable = JSON.stringify([
    f.caseId, f.vendorId, f.accountId, f.amountCents, f.orderId, f.firstPayment, [...f.factIds].sort(),
  ]);
  return createHash("sha256").update(stable).digest("hex");
}

type Compared = Pick<TicketFields, "vendorId" | "accountId" | "amountCents">;
export interface TicketMismatch { field: string; ticket: unknown; asked: unknown }

/** A real ticket used for another vendor, account or amount is refused. Values must match in type as well. */
export function compareTicket(ticket: Compared, request: Compared): { ok: boolean; mismatches: TicketMismatch[] } {
  const mismatches = (["vendorId", "accountId", "amountCents"] as const)
    .filter((field) => ticket[field] !== request[field])
    .map((field) => ({ field, ticket: ticket[field], asked: request[field] }));
  return { ok: mismatches.length === 0, mismatches };
}
