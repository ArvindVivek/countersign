import { openLocal } from "@/db/client";
import { workspaces } from "@/db/schema";
import { POST as approvalRoute } from "@/app/api/vault/approval/route";
import { POST as executeRoute } from "@/app/api/vault/execute/route";
import { POST as ticketRoute } from "@/app/api/vault/ticket/route";
import { evaluatePolicies, type PastCall } from "@/core/policy";
import { readPolicies } from "./local";
import { setSwyRunner, type SwyInput, type SwyProject } from "./swy";

/** Test helpers only. Gives each file a clean database and a company to work in. */
export async function freshCompany(id = "ws_test") {
  (globalThis as unknown as { __countersignDb: unknown }).__countersignDb ??= openLocal("memory");
  const d = await (globalThis as unknown as { __countersignDb: ReturnType<typeof openLocal> }).__countersignDb;
  await d.insert(workspaces).values({ id, name: id, simNow: "2026-09-14T13:00:00Z", settings: { evidenceRule: true, frozen: false, autoPayUnderCents: 2_500_000 } });
  return { d, id };
}

export interface FakeWorld { calls: { project: SwyProject; tool: string; input: SwyInput }[]; mailbox: string; mailFails: boolean; stripeFails: boolean; stripeLost: "silent" | "busy" | null; stripeCapped: boolean; payoutFails: boolean; duringTransfer?: () => Promise<unknown>; down: boolean; /** Our route ran, but its answer never came back. */ dropExecute: boolean }
const refusal = (tool: string, error: string, category: string) => `log line\n${JSON.stringify({ error, category })}\nfailed tool=${tool}`;
/**
 * Stands in for the Swytchcode program: same policy files, one shared history for both projects, the same error text and
 * exit codes, and our real routes behind it. Only Stripe and Gmail are made up.
 */
export function fakeSwytchcode(): FakeWorld {
  const world: FakeWorld = { calls: [], mailbox: "own@example.com", mailFails: false, stripeFails: false, stripeLost: null, stripeCapped: false, payoutFails: false, down: false, dropExecute: false };
  // Rules and counts belong to a workspace, and each project has its own.
  const past: Record<"agent" | "vault", PastCall[]> = { agent: [], vault: [] };
  const routes: Record<string, (r: Request) => Promise<Response>> = { "countersign.ticket.create": ticketRoute, "countersign.payment.execute": executeRoute, "countersign.approval.create": approvalRoute };
  setSwyRunner(async (project, tool, input) => {
    if (world.down) return { error: refusal(tool, "network", "network_error"), cause: 4 };
    world.calls.push({ project, tool, input });
    const file = readPolicies(project), history = past[project];
    if (!file.policies.find((p) => p.id === "allowed-tools")!.target.includes(tool)) return { error: refusal(tool, "not configured", "not_found"), cause: 2 };
    if (tool === "stripe.transfer.create" && world.stripeLost === "silent") return { error: refusal(tool, "timed out", "network_error"), cause: 4 };
    if (tool === "stripe.transfer.create" && world.stripeCapped) return { error: refusal(tool, 'blocked by policy "daily-transfer-cap": This would pass the daily bank limit of $250,000', "policy_denied"), cause: 6 };
    const args = { ...input } as Record<string, unknown>, now = new Date().toISOString();
    const v = evaluatePolicies(file, { tool, args }, history, now);
    if (v.decision !== "allow") return { error: refusal(tool, v.policyId ? `blocked by policy "${v.policyId}": ${v.message}` : "blocked by on_no_match", "policy_denied"), cause: 6 };
    const answer = async (): Promise<{ status: number; data: unknown }> => {
      if (routes[tool]) {
        const r = await routes[tool](new Request("http://localhost/api/vault", { method: "POST", headers: { "x-vault-key": process.env.VAULT_KEY ?? "" }, body: JSON.stringify(input.body) }));
        return { status: r.status, data: await r.json() };
      }
      if (tool === "gmail.user.profile.get") return { status: 200, data: { emailAddress: world.mailbox } };
      if (tool === "gmail.user.send.create1") return world.mailFails ? { status: 403, data: {} } : { status: 200, data: { id: `mail_${world.calls.length}` } };
      if (tool === "stripe.transfer.create") await world.duringTransfer?.();
      if (tool === "stripe.transfer.create" && world.stripeLost) return { status: 503, data: {} };
      if (tool === "stripe.transfer.create") return world.stripeFails ? { status: 400, data: {} } : { status: 200, data: { id: "tr_test", livemode: false } };
      if (tool === "stripe.payout.create") return world.payoutFails ? { status: 400, data: {} } : { status: 200, data: { id: "po_test", livemode: false } };
      return { status: 200, data: {} };
    };
    const a = await answer();
    if (world.dropExecute && tool === "countersign.payment.execute") return { error: refusal(tool, "timed out", "network_error"), cause: 4 };
    history.push({ tool, args, response: a.data, at: now, ok: a.status < 300 });
    return { value: { status_code: a.status, data: a.data } };
  });
  return world;
}
