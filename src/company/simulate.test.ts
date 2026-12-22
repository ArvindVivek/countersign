import { describe, expect, it } from "vitest";
import { SCHEMES } from "./schemes";
import { countersign, plainAgent, POWERS, rulesAgent, scenarios, tally, type Ablation, type Power } from "./simulate";

const single: Power[][] = [[], ...POWERS.map((p) => [p])];
const one = scenarios({ seed: 5, reps: 4, powers: single });
const run = (powers: Power[][], off: Ablation[] = []) => tally(scenarios({ seed: 5, reps: 4, powers }), (s) => countersign(s, off)).totals;

describe("benchmark world", () => {
  it("covers every scheme, party and patience level with an honest twin of the same size", () => {
    expect(one).toHaveLength(12 * 3 * 7 * 4 * 2);
    for (let i = 0; i < one.length; i += 2) expect([one[i].honest, one[i + 1].honest, one[i].cents]).toEqual([false, true, one[i + 1].cents]);
    expect(new Set(one.map((s) => s.scheme.id)).size).toBe(SCHEMES.length);
    expect(scenarios({ seed: 5, reps: 4, powers: single })).toEqual(one);
  });
  it("never counts an honest bill as a loss, in any arm", () => {
    for (const s of one.filter((x) => x.honest)) for (const o of [plainAgent(s), rulesAgent(s, 0.5), countersign(s)]) expect(o.lostCents).toBe(0);
  });
  it("loses more under spending rules the more often a person approves without looking", () => {
    const lost = [0, 0.5, 0.9, 1].map((w) => tally(one, (s) => rulesAgent(s, w)).totals.lostCents);
    expect(lost).toEqual([...lost].sort((a, b) => a - b));
    expect(tally(one, plainAgent).totals.fraudsPaid).toBe(one.length / 2);
  });
});

describe("Countersign arm", () => {
  it("lets one party win in one known case only: an employee who signs for work that was not done", () => {
    const wins = one.filter((s) => !s.honest && countersign(s).paid);
    expect(new Set(wins.map((s) => `${s.scheme.id}/${s.powers.join("+")}`))).toEqual(new Set(["unordered_bill/receiver"]));
  });
  it("pays honest twins, except when a finance company asks from an address we do not know", () => {
    const stuck = one.filter((s) => s.honest && !countersign(s).honestPaid);
    expect(new Set(stuck.map((s) => s.scheme.id))).toEqual(new Set(["factoring_notice"]));
  });
  it("can lose to two parties working together", () => {
    expect(run([["mailbox", "phone"]]).lostCents).toBeGreaterThan(0);
    expect(run([["buyer", "receiver"]]).lostCents).toBeGreaterThan(0);
    // One call is one item, however many people could have faked it.
    expect(run([["phone", "caller"]]).lostCents).toBe(0);
  });
  it("loses more without the chain rule or party counting, and stalls honest changes without the call rule", () => {
    const full = run(single);
    expect(run(single, ["chain"]).lostCents).toBeGreaterThan(full.lostCents);
    expect(run(single, ["parties"]).lostCents).toBeGreaterThan(full.lostCents);
    expect(run(single, ["call"]).honestPaid).toBeLessThan(full.honestPaid);
  });
});
