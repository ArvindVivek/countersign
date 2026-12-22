import { makeGateway, PAY, TICKET, type Args, type Send } from "./shared";
import { swy } from "./swy";
import type { Outcome } from "./events";
import { fromVault } from "./verifier";

const send: Send = async (_workspaceId, tool, args): Promise<Outcome<Args>> => {
  const input = tool.startsWith("gmail.") ? { params: Object.fromEntries(Object.entries(args).map(([k, v]) => [k, String(v)])) } : { body: args };
  const r = await swy("agent", tool, input);
  if (tool === TICKET) return fromVault<Args>(r, "ticket_id", (ticket_id) => ({ ticket_id }), "Ticket issued.");
  if (tool === PAY) return fromVault<Args>(r, "payment_id", (payment_id) => ({ payment_id }), "Paid.");
  if (r.kind === "ok") return r.status < 300
    ? { decision: "allowed", layer: "swytchcode", ruleId: null, message: "Done.", data: r.data as Args }
    : { decision: "error", layer: "swytchcode", ruleId: null, message: "The other service refused this call." };
  return { decision: r.kind, layer: "swytchcode", ruleId: r.kind === "blocked" ? r.ruleId : null, message: r.message };
};
export const swytchcodeGateway = makeGateway("swytchcode", send);
