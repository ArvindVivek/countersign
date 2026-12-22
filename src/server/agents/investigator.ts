import { z } from "zod";
import type { CheckId, Explanation } from "@/core/types";
import { complete, type CallMode } from "./llm";
import type { WallView } from "./wall";

const EXPLANATIONS = ["honest_change", "typing_mistake", "outside_impostor", "hijacked_mailbox", "insider"] as const satisfies readonly Explanation[];
const WEIGHTS = ["likely", "possible", "unlikely"] as const;
export const investigatorSchema = z.object({
  explanations: z.array(z.object({ explanation: z.enum(EXPLANATIONS), weight: z.enum(WEIGHTS) })),
  suggestedCheck: z.enum(["match_order", "match_receipt", "payment_history", "call_trusted_contact", "ask_person"]),
  reason: z.string(),
});
export type Investigation = z.infer<typeof investigatorSchema>;

export const INVESTIGATOR_SYSTEM = `You help an accounts payable team look into one request. You see codes and numbers only, never the message itself.
Weigh five explanations: honest_change (the request is real, for a bill this means an ordinary bill), typing_mistake, outside_impostor, hijacked_mailbox (the real mailbox, wrong person), insider (one of our own employees).
List each one once, most likely first, with a weight word: likely, possible or unlikely. Never give a percentage.
Then suggest one check from checksLeft that best tells the top explanations apart. If checksLeft is empty, suggest ask_person.
A call to a trusted number is the only check that settles a change to where money goes.
reason: one short plain sentence, under 20 words, about the check. No codes and no jargon.`;

export const EXPLANATION_TEXT: Record<Explanation, string> = {
  honest_change: "an honest request", typing_mistake: "a typing mistake", outside_impostor: "someone outside pretending to be them",
  hijacked_mailbox: "a thief inside the real mailbox", insider: "someone on our own staff",
};
export const CHECK_TEXT: Record<CheckId, string> = {
  match_order: "match the bill to a purchase order", match_receipt: "look for proof the work was received", payment_history: "compare with past payments",
  call_trusted_contact: "call a number we already trust", ask_person: "ask a person",
};

export function investigateByRules(v: WallView): Investigation {
  const has = (r: WallView["signals"][number]) => v.signals.includes(r);
  const score: Record<Explanation, number> = {
    honest_change: v.sender === "trusted" ? 3 : v.changesWhereMoneyGoes ? 1 : 2,
    typing_mistake: v.gaps.includes("bill_over_order") ? 3 : 1,
    outside_impostor: (v.sender === "trusted" ? 0 : 2) + (has("lookalike_domain") ? 2 : 0) + (has("contact_then_bank") ? 1 : 0) + (v.triesToGiveOrders ? 1 : 0),
    hijacked_mailbox: v.sender === "trusted" && v.changesWhereMoneyGoes ? 2 : 0,
    insider: has("employee_account") ? 4 : has("climbing_bills") ? 2 : 0,
  };
  const ranked = [...EXPLANATIONS].sort((a, b) => score[b] - score[a]);
  const call = v.checksLeft.includes("call_trusted_contact");
  const suggestedCheck = v.changesWhereMoneyGoes && call ? "call_trusted_contact" : v.checksLeft[0] ?? "ask_person";
  return {
    explanations: ranked.map((explanation) => ({ explanation, weight: score[explanation] >= 3 ? "likely" : score[explanation] >= 1 ? "possible" : "unlikely" })),
    suggestedCheck,
    reason: suggestedCheck === "call_trusted_contact" ? "Only someone at a number we already trust can tell a real change from a fake one."
      : suggestedCheck === "ask_person" ? "Our records cannot settle this, so a person should look."
        : "This is quick, and it does not depend on anything the sender told us.",
  };
}

export async function investigate(workspaceId: string, caseId: string, view: WallView): Promise<{ output: Investigation; mode: CallMode }> {
  const { output, mode } = await complete({
    workspaceId, caseId, agent: "investigator", system: INVESTIGATOR_SYSTEM, user: JSON.stringify(view), schema: investigatorSchema, maxTokens: 500,
    rules: () => investigateByRules(view),
  });
  const seen = new Set<Explanation>();
  // No invented odds may reach the screen, even inside a sentence.
  const reason = /%|percent/i.test(output.reason) || output.reason.length > 200 ? investigateByRules(view).reason : output.reason;
  return { output: { ...output, reason, explanations: output.explanations.filter((e) => !seen.has(e.explanation) && seen.add(e.explanation)) }, mode };
}
