import { z } from "zod";
import { vaultRoute } from "@/server/gateway/vault-http";
import { issueTicket } from "@/server/gateway/verifier";

const body = z.object({ case_id: z.string().min(1).max(200), workspace_id: z.string().min(1).max(200) });
export const POST = vaultRoute(body, (b) => issueTicket(b.workspace_id, b.case_id), (a) => ({ ticket_id: a.ticketId }));
