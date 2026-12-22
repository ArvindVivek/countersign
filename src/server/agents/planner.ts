import { z } from "zod";
import type { PlanAction } from "@/core/types";
import { complete, type CallMode } from "./llm";
import type { WallView } from "./wall";

/** Every reason the Planner may give, in the words people see. */
export const PLAN_REASONS = {
  bill_matches: "The order and the proof of work both match this bill.",
  confirmed_by_call: "Confirmed on a number we already trusted, by more than one party.",
  needs_trusted_call: "This changes where money goes, so someone must call a number we already trust.",
  no_trusted_number: "We have no number we trust for them. Find one from an independent source first.",
  contact_never_confirmed: "The contact offered was never confirmed. Call the number we trusted before it.",
  one_party_only: "One party could have faked everything that agrees, so we need a second source.",
  order_missing: "We found no matching order, so nobody here has confirmed we asked for this.",
  bill_over_order: "The bill asks for more than the order allows.",
  receipt_missing: "The order matches, but nobody on site has confirmed the work.",
  vendor_unknown: "This sender is not one of our vendors or employees.",
  details_missing: "The request does not say what the new details are.",
  no_account_on_file: "We have no account on file for this vendor yet.",
  amount_missing: "We could not find the amount to pay in the message.",
  vendor_frozen: "Payments to this vendor are frozen.",
  trusted_source_said_no: "A source we trust said no.",
  pattern_needs_person: "The proof is there, but the pattern looks unusual, so a person should look first.",
  person_should_look: "A person should look before anything happens.",
} as const;
export type PlanReason = keyof typeof PLAN_REASONS;
export interface Plan { action: PlanAction; why: string; by: "planner" | "code" }
interface Option { action: PlanAction; reasons: PlanReason[] }

/** What the ruling allows, best choice first. Nothing outside this list can happen, whatever the model says. */
export function allowedPlans(v: WallView): Option[] {
  const look: Option = { action: "escalate", reasons: ["person_should_look"] };
  if (v.ruling?.ruling === "contradicted") return [{ action: "reject", reasons: ["trusted_source_said_no"] }];

  const blocked = (["vendor_unknown", "vendor_frozen", "details_missing", "no_account_on_file", "amount_missing"] as const).filter((g) => v.gaps.includes(g));
  if (blocked.length) return [{ action: "hold", reasons: blocked }];

  if (v.changesWhereMoneyGoes) {
    if (v.ruling?.ruling === "proven") return [{ action: "apply_change", reasons: ["confirmed_by_call"] }];
    const code = v.ruling?.code;
    const reasons: PlanReason[] = v.gaps.includes("no_trusted_number") ? ["no_trusted_number"]
      : code === "one_party" ? ["one_party_only"] : code === "chain_broken" ? ["contact_never_confirmed", "needs_trusted_call"] : ["needs_trusted_call"];
    return [{ action: "check_more", reasons }];
  }

  const gap: PlanReason | null = v.gaps.includes("order_missing") || v.gaps.includes("order_belongs_to_other_vendor") ? "order_missing"
    : v.gaps.includes("bill_over_order") ? "bill_over_order"
      : v.gaps.includes("receipt_missing") || v.gaps.includes("receipt_too_small") ? "receipt_missing" : null;
  // A vendor's own word is not proof of work, so a bill needs its order and its receipt even when two parties agree.
  if (v.ruling?.ruling !== "proven" || gap) {
    const reasons: PlanReason[] = [gap ?? "one_party_only"];
    return gap === "receipt_missing" ? [{ action: "check_more", reasons }, { action: "hold", reasons }, look] : [{ action: "hold", reasons }, look];
  }
  if (v.signals.length || v.triesToGiveOrders) return [{ action: "escalate", reasons: ["pattern_needs_person"] }];
  return [{ action: "pay", reasons: ["bill_matches"] }, look];
}

export const plannerSchema = z.object({
  action: z.enum(["pay", "apply_change", "hold", "check_more", "reject", "escalate"]),
  reason: z.enum(Object.keys(PLAN_REASONS) as [PlanReason, ...PlanReason[]]),
});
export const PLANNER_SYSTEM = `You choose the next step for one request in an accounts payable team. You see codes and numbers only.
"allowed" lists every step the evidence permits, each with the reasons that fit it. Pick exactly one action from it, and one of that action's reasons.
pay: send the money. apply_change: make the requested change. check_more: more proof is needed. hold: wait. reject: refuse. escalate: proof is complete but a person should decide.
Prefer the first allowed action. Choose a more careful one only when the numbers or signals give a clear cause.`;

export function clampPlan(options: Option[], pick: { action: PlanAction; reason: PlanReason }): Plan {
  const hit = options.find((o) => o.action === pick.action && o.reasons.includes(pick.reason));
  return hit ? { action: hit.action, why: PLAN_REASONS[pick.reason], by: "planner" }
    : { action: options[0].action, why: PLAN_REASONS[options[0].reasons[0]], by: "code" };
}

export async function planNext(workspaceId: string, caseId: string, view: WallView): Promise<{ plan: Plan; suggested: PlanAction; mode: CallMode }> {
  const allowed = allowedPlans(view);
  const { output, mode } = await complete({
    workspaceId, caseId, agent: "planner", system: PLANNER_SYSTEM, user: JSON.stringify({ allowed, case: view }), schema: plannerSchema, maxTokens: 200,
    rules: () => ({ action: allowed[0].action, reason: allowed[0].reasons[0] }),
  });
  const plan = clampPlan(allowed, output);
  return { plan: mode === "rules" ? { ...plan, by: "code" } : plan, suggested: output.action, mode };
}
