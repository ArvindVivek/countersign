import { z } from "zod";
import { vaultRoute } from "@/server/gateway/vault-http";
import { approveTicket } from "@/server/gateway/verifier";

const id = z.string().min(1).max(200);
const body = z.object({ ticket_id: id, approver_id: id, card_fingerprint: id, workspace_id: id });
export const POST = vaultRoute(body, (b) => approveTicket(b.workspace_id, b.ticket_id, b.approver_id, b.card_fingerprint), (a) => ({ approval_id: a.approvalId }));
