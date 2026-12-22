import { and, eq, gte, sql } from "drizzle-orm";
import { readFileSync } from "node:fs";
import path from "node:path";
import { evaluatePolicies, type PastCall, type PolicyFile } from "@/core/policy";
import { db } from "@/db/client";
import { gateEvents, workspaces } from "@/db/schema";
import { sentence } from "./format";
import { makeGateway, PAY, TICKET, type Args, type Send } from "./shared";
import type { Outcome } from "./events";
import { executeTicket, fromVerifier, issueTicket } from "./verifier";

/** The same file Swytchcode reads, so the rules cannot drift apart. */
export const readPolicies = (project: "agent" | "vault"): PolicyFile =>
  JSON.parse(readFileSync(path.join(process.cwd(), "swytchcode", project, ".swytchcode", "integrations", "policies.json"), "utf8"));

/** The tools each project has at all. The rules are shared by both projects, so this list is what keeps the bank away from the agent. */
export const toolsOf = (project: "agent" | "vault"): string[] =>
  Object.keys((JSON.parse(readFileSync(path.join(process.cwd(), "swytchcode", project, ".swytchcode", "tooling.json"), "utf8")) as { tools: object }).tools);

/** Past calls that were really sent. Like Swytchcode, a call a rule stopped does not count toward a limit. */
async function past(workspaceId: string): Promise<{ now: string; history: PastCall[] }> {
  const d = await db();
  const [w] = await d.select({ now: workspaces.simNow }).from(workspaces).where(eq(workspaces.id, workspaceId));
  if (!w) throw new Error("Unknown workspace");
  const since = new Date(Date.parse(w.now) - 31 * 86_400_000).toISOString();
  const rows = await d.select().from(gateEvents).where(and(eq(gateEvents.workspaceId, workspaceId), gte(gateEvents.at, since), sql`${gateEvents.args}->>'workspace_id' = ${workspaceId}`));
  return {
    now: w.now,
    history: rows.filter((e) => e.decision === "allowed" || e.layer === "verifier").map((e) => ({
      tool: e.tool, args: e.args, at: e.at, ok: e.decision === "allowed",
      response: e.tool === TICKET ? { ticket_id: e.ticketId } : { approval_id: e.args.approval_id },
    })),
  };
}

const send: Send = async (workspaceId, tool, args): Promise<Outcome<Args>> => {
  if (!toolsOf("agent").includes(tool)) return { decision: "blocked", layer: "local_policy", ruleId: "allowed-tools", message: `The agent has no tool called ${tool}.` };
  const { now, history } = await past(workspaceId);
  const verdict = evaluatePolicies(readPolicies("agent"), { tool, args }, history, now);
  if (verdict.decision !== "allow") return { decision: "blocked", layer: "local_policy", ruleId: verdict.policyId ?? "allowed-tools", message: sentence(verdict.message) };
  if (tool === TICKET) {
    const out = fromVerifier(await issueTicket(workspaceId, String(args.case_id)), "local_policy", "Ticket issued.");
    return { ...out, data: out.data && { ticket_id: out.data.ticketId } };
  }
  if (tool === PAY) {
    const out = fromVerifier(await executeTicket(workspaceId, {
      ticketId: String(args.ticket_id), vendorId: String(args.vendor_id), accountId: String(args.account_id), amountCents: Number(args.amount_cents),
      approvalId: args.approval_id ? String(args.approval_id) : null,
    }), "local_policy", "Paid.");
    return { ...out, data: out.data && { payment_id: out.data.paymentId } };
  }
  return { decision: "error", layer: "local_policy", ruleId: null, message: "No mailbox is connected on this computer." };
};

export const localGateway = makeGateway("local", send);
