import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db/client";
import { payments, tickets } from "@/db/schema";
import type { Gateway } from "@/server/contracts";
import { finish, type Outcome } from "./events";
import { BANK_UNKNOWN, UNKNOWN_TEXT } from "./verifier";

export type Args = Record<string, unknown>;
/** Sends one call and says what happened. `idKey` names the id the caller wants back. */
export type Send = (workspaceId: string, tool: string, args: Args) => Promise<Outcome<Args>>;
export const TICKET = "countersign.ticket.create";
export const PAY = "countersign.payment.execute";

/** Both gateways differ only in who judges the call. The arguments, the record and the alarm are the same. */
export function makeGateway(kind: Gateway["kind"], send: Send): Gateway {
  return {
    kind,
    async createTicket(ctx, { caseId }) {
      const args = { case_id: caseId, workspace_id: ctx.workspaceId };
      const out = await send(ctx.workspaceId, TICKET, args);
      const ticketId = out.data?.ticket_id as string | undefined;
      return finish(ctx, TICKET, args, { ...out, data: ticketId ? { ticketId } : undefined }, { caseId, ticketId });
    },
    async execute(ctx, req) {
      const d = await db();
      const [t] = await d.select({ caseId: tickets.caseId, needsApproval: tickets.needsApproval }).from(tickets).where(and(eq(tickets.workspaceId, ctx.workspaceId), eq(tickets.id, req.ticketId)));
      const args = {
        ticket_id: req.ticketId, vendor_id: req.vendorId, account_id: req.accountId, amount_cents: req.amountCents, workspace_id: ctx.workspaceId,
        needs_approval: t?.needsApproval ?? false, ...(req.approvalId && { approval_id: req.approvalId }),
      };
      let out = await send(ctx.workspaceId, PAY, args);
      if (out.decision === "error" && t) {
        // The bank may have paid while the answer got lost. The books decide, not the missing answer.
        const [p] = await d.select({ id: payments.id, state: payments.state }).from(payments).where(and(eq(payments.workspaceId, ctx.workspaceId), eq(payments.ticketId, req.ticketId), inArray(payments.state, ["sent", "arrived", "waiting"])));
        if (p?.state === "waiting") { if (!out.ruleId) out = { ...out, ruleId: BANK_UNKNOWN, message: UNKNOWN_TEXT }; }
        else if (p) out = { ...out, decision: "allowed", ruleId: null, message: "Paid. The answer was lost on the way back, so we checked our own record.", data: { payment_id: p.id } };
      }
      const paymentId = out.data?.payment_id as string | undefined;
      return finish(ctx, PAY, args, { ...out, data: paymentId ? { paymentId } : undefined }, { caseId: t?.caseId, ticketId: t ? req.ticketId : null });
    },
    async tryTool(ctx, tool, asked) {
      const args = tool.startsWith("countersign.") ? { ...asked, workspace_id: ctx.workspaceId } : asked;
      return finish(ctx, tool, args, await send(ctx.workspaceId, tool, args));
    },
  };
}
