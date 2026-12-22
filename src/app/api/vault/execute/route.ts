import { z } from "zod";
import { vaultRoute } from "@/server/gateway/vault-http";
import { executeTicket } from "@/server/gateway/verifier";

const id = z.string().min(1).max(200);
const body = z.object({
  ticket_id: id, vendor_id: id, account_id: id, workspace_id: id, amount_cents: z.number().int().positive(), approval_id: id.nullish(),
});
export const POST = vaultRoute(body, (b) => executeTicket(b.workspace_id, {
  ticketId: b.ticket_id, vendorId: b.vendor_id, accountId: b.account_id, amountCents: b.amount_cents, approvalId: b.approval_id ?? null,
}), (a) => ({ payment_id: a.paymentId }));
