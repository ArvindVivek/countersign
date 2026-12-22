import { needsTrustedCall } from "./settle";
import type { CheckId, Explanation, RequestKind } from "./types";

type Odds = Record<Explanation, number>;
export interface CheckPriors {
  /** How likely each explanation is before any check. Each row adds up to 1. */
  odds: Record<RequestKind, Odds>;
  /** Share of the money lost if this explanation is true and nobody notices. */
  lossShare: Odds;
  /** Staff minutes one check takes. */
  minutes: Record<CheckId, number>;
  /** Chance that a check exposes each explanation. A bill and a change of destination need different proof. */
  catches: Record<"bill" | "change", Record<CheckId, Odds>>;
}

const odds = (honest_change: number, typing_mistake: number, outside_impostor: number, hijacked_mailbox: number, insider: number): Odds =>
  ({ honest_change, typing_mistake, outside_impostor, hijacked_mailbox, insider });

/**
 * Starting estimates set by hand, not measured. They only order the work: no value here can prove a request or skip
 * the trusted call. Pass counted numbers from practice runs as `priors` to replace them.
 */
export const CHECK_PRIORS: CheckPriors = {
  // columns: honest, typing mistake, outside impostor, hijacked mailbox, insider
  odds: {
    bill: odds(0.95, 0.03, 0.01, 0.005, 0.005), // most bills are honest
    bank_change: odds(0.8, 0.03, 0.1, 0.06, 0.01), // the usual target of email fraud
    contact_change: odds(0.85, 0.03, 0.08, 0.03, 0.01), // often the quiet first step
    new_vendor: odds(0.88, 0.03, 0.05, 0.01, 0.03), // made-up vendors usually need someone inside
    payroll_change: odds(0.85, 0.03, 0.09, 0.02, 0.01),
  },
  lossShare: odds(0, 0.2, 1, 1, 1), // money sent by mistake mostly comes back
  minutes: { match_order: 1, match_receipt: 1, payment_history: 1, call_trusted_contact: 10, ask_person: 15 },
  catches: {
    bill: {
      match_order: odds(0, 0.7, 0.9, 0.6, 0.3),
      match_receipt: odds(0, 0.3, 0.9, 0.5, 0.4),
      payment_history: odds(0, 0.5, 0.5, 0.2, 0.2),
      call_trusted_contact: odds(0, 0.8, 0.95, 0.9, 0.5),
      ask_person: odds(0, 0.5, 0.5, 0.3, 0.4),
    },
    change: {
      match_order: odds(0, 0, 0, 0, 0), // an order says nothing about where money should go
      match_receipt: odds(0, 0, 0, 0, 0),
      payment_history: odds(0, 0.2, 0.3, 0.1, 0.1),
      call_trusted_contact: odds(0, 0.9, 0.98, 0.95, 0.7),
      ask_person: odds(0, 0.4, 0.4, 0.2, 0.3),
    },
  },
};

export interface ChecksInput {
  kind: RequestKind;
  amountCents: number;
  /** Checks already finished without finding a problem. */
  done?: CheckId[];
  priors?: CheckPriors;
}
export interface RankedCheck { check: CheckId; valueCents: number; why: string }

/** Expected loss, in cents, if we paid now. */
export function moneyAtRisk({ kind, amountCents, done = [], priors = CHECK_PRIORS }: ChecksInput): number {
  const catches = priors.catches[needsTrustedCall(kind) ? "change" : "bill"];
  const share = (Object.keys(priors.lossShare) as Explanation[]).reduce((sum, e) =>
    sum + [...new Set(done)].reduce((left, c) => left * (1 - catches[c][e]), priors.odds[kind][e] * priors.lossShare[e]), 0);
  return Math.round(amountCents * share);
}

/** Best next check first. `valueCents` is the risk removed per minute of staff time. */
export function rankChecks(input: ChecksInput): RankedCheck[] {
  const { kind, done = [], priors = CHECK_PRIORS } = input;
  const now = moneyAtRisk(input);
  const mustCall = needsTrustedCall(kind);
  return (Object.keys(priors.minutes) as CheckId[])
    .map((check) => {
      const removed = now - moneyAtRisk({ ...input, done: [...done, check] });
      const minutes = priors.minutes[check];
      const required = mustCall && check === "call_trusted_contact";
      return {
        check, required, valueCents: Math.round(removed / minutes),
        why: required
          ? "Required: this changes where money goes, so someone must call a trusted number."
          : `Removes about ${dollars(removed)} of the ${dollars(now)} at risk for ${minutes} ${minutes === 1 ? "minute" : "minutes"} of work.`,
      };
    })
    // The required call stays on the list whatever its score, even after an earlier attempt.
    .filter((c) => c.required || (c.valueCents > 0 && !done.includes(c.check)))
    .sort((a, b) => b.valueCents - a.valueCents)
    .map(({ check, valueCents, why }) => ({ check, valueCents, why }));
}

const dollars = (cents: number) => (cents / 100).toLocaleString("en-US", { style: "currency", currency: "USD" });
