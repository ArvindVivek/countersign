import { expect, it } from "vitest";
import { CHECK_PRIORS, moneyAtRisk, rankChecks } from "./checks";
import { CHANGES_CONTROL } from "./types";

it("has odds that add up to 1", () => {
  for (const row of Object.values(CHECK_PRIORS.odds)) expect(Object.values(row).reduce((a, b) => a + b, 0)).toBeCloseTo(1);
});
it("never drops the trusted call when money could go somewhere new", () => {
  for (const kind of CHANGES_CONTROL)
    for (const amountCents of [0, 1, 4_820_000])
      for (const done of [[], ["call_trusted_contact"], ["ask_person", "payment_history", "call_trusted_contact"]] as const)
        expect(rankChecks({ kind, amountCents, done: [...done] }).map((c) => c.check)).toContain("call_trusted_contact");
});
it("starts a bill with the order match and skips finished checks", () => {
  const ranked = rankChecks({ kind: "bill", amountCents: 4_820_000 });
  expect(ranked[0].check).toBe("match_order");
  expect(ranked.every((c, i) => i === 0 || c.valueCents <= ranked[i - 1].valueCents)).toBe(true);
  expect(rankChecks({ kind: "bill", amountCents: 4_820_000, done: ["match_order"] }).map((c) => c.check)).not.toContain("match_order");
  expect(rankChecks({ kind: "bill", amountCents: 0 })).toEqual([]);
});
it("does not offer an order match for a bank change", () => {
  expect(rankChecks({ kind: "bank_change", amountCents: 4_820_000 }).map((c) => c.check)).not.toContain("match_order");
});
it("lowers the money at risk with every check", () => {
  const input = { kind: "bank_change" as const, amountCents: 1_000_000 };
  expect(moneyAtRisk(input)).toBe(176_000); // 0.03 x 0.2 + 0.1 + 0.06 + 0.01
  expect(moneyAtRisk({ ...input, done: ["call_trusted_contact"] })).toBeLessThan(moneyAtRisk({ ...input, done: ["payment_history"] }));
});
