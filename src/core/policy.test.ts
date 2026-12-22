import { describe, expect, it } from "vitest";
import { daysFrom, T0 } from "./fixtures";
import { evaluatePolicies, runPolicyTests, type PastCall, type Policy, type PolicyCondition, type PolicyFile } from "./policy";

const PAY = "countersign.payment.execute", TICKET = "countersign.ticket.create";
const file = (policies: Partial<Policy>[], over: Partial<PolicyFile> = {}): PolicyFile => ({
  version: 2, ...over,
  policies: policies.map((p, i) => ({ id: `p${i}`, target: [PAY], when: { field: "$tool", operator: "exists" }, action: { type: "POLICY_BLOCKED", message: "no" }, ...p })),
});
const decide = (f: PolicyFile, args: Record<string, unknown> = {}, history: PastCall[] = [], tool = PAY) => evaluatePolicies(f, { tool, args }, history, T0);
const hits = (when: PolicyCondition, args: Record<string, unknown> = {}, history: PastCall[] = []) => decide(file([{ when }]), args, history).decision === "block";
const paid = (args: Record<string, unknown>, daysAgo = 0.1, over: Partial<PastCall> = {}): PastCall => ({ tool: PAY, args, at: daysFrom(-daysAgo), ...over });

describe("deciding", () => {
  it("denies whatever no rule allows, and lets a block beat an approval and an approval beat an allow", () => {
    const allow = { action: { type: "ALLOW" } }, ask = { action: { type: "REQUIRES_APPROVAL", message: "wait" } };
    const deny = { defaults: { on_no_match: "deny" } };
    expect(decide(file([allow], deny))).toEqual({ decision: "allow", policyId: "p0", message: "" });
    expect(decide(file([allow], deny), {}, [], "bank.transfer.create")).toMatchObject({ decision: "block", policyId: null });
    expect(decide(file([allow, ask], deny))).toMatchObject({ decision: "approval", policyId: "p1", message: "wait" });
    expect(decide(file([allow, ask, {}], deny))).toMatchObject({ decision: "block", policyId: "p2" });
    expect(decide(file([]))).toMatchObject({ decision: "allow", policyId: null });
  });
  it("matches wildcard targets and treats dots literally", () => {
    const at = (target: string, tool: string) => decide(file([{ target: [target] }]), {}, [], tool).decision;
    expect(at("*", "a.b")).toBe("block");
    expect(at("countersign.*", PAY)).toBe("block");
    expect(at("countersign.*", "countersignXpay")).toBe("allow");
  });
  it("skips rules that are off or only watching", () => {
    expect(decide(file([{ enabled: false }, { mode: "monitor" }])).decision).toBe("allow");
  });
  it("fills in placeholders and hides secret-looking fields", () => {
    const f = file([{ action: { type: "POLICY_BLOCKED", message: "{{amount}} to {{to.name}} {{api_key}} {{gone}}" } }]);
    expect(decide(f, { amount: 5, to: { name: "Dana" }, api_key: "x" }).message).toBe("5 to Dana [REDACTED] unknown");
  });
});

describe("conditions", () => {
  it("compares", () => {
    expect(hits({ field: "a", operator: "==", value: 1 }, { a: 1 })).toBe(true);
    expect(hits({ field: "a", operator: "==", value: 1 }, { a: "1" })).toBe(false);
    expect(hits({ field: "a", operator: "!=", value: 1 }, { a: 2 })).toBe(true);
    expect(hits({ field: "a", operator: "!=", value: 1 })).toBe(false);
    for (const [operator, want] of [[">", false], [">=", true], ["<", false], ["<=", true]] as const) expect(hits({ field: "a", operator, value: 5 }, { a: 5 })).toBe(want);
    expect(hits({ field: "A", operator: "in", value: [1, 2] }, { body: { a: 2 } })).toBe(true);
    expect(hits({ field: "a", operator: "not_in", value: [1] })).toBe(true);
    expect(hits({ field: "a", operator: "not_in", value: [1] }, { a: [] })).toBe(false);
    expect(hits({ field: "a", operator: "not_in", value: [1] }, { a: [1, 9] })).toBe(true);
    expect(hits({ field: "items[*].price", operator: ">", value: 5 }, { items: [{ price: 1 }, { price: 9 }] })).toBe(true);
    expect(hits({ field: "items[0].price", operator: ">", value: 5 }, { items: [{ price: 1 }, { price: 9 }] })).toBe(false);
    expect(hits({ field: "a", operator: "exists" }, { a: null })).toBe(false);
  });
  it("reads named lists and other fields", () => {
    const f = file([{ when: { field: "vendor", operator: "not_in", value: { $list: "ok" } } }], { lists: { ok: ["v1"] } });
    expect(decide(f, { vendor: "v1" }).decision).toBe("allow");
    expect(decide(f, { vendor: "v2" }).decision).toBe("block");
    expect(hits({ field: "a", operator: "==", value: { $field: "b" } }, { a: 1, b: 1 })).toBe(true);
  });
  it("combines", () => {
    const yes = { field: "$tool", operator: "exists" }, no = { field: "zzz", operator: "exists" };
    expect(hits({ operator: "all", conditions: [yes, no] })).toBe(false);
    expect(hits({ operator: "any", conditions: [no, yes] })).toBe(true);
    expect(hits({ operator: "not", conditions: [no] })).toBe(true);
  });
});

describe("earlier calls", () => {
  it("counts a rate and frees up with time", () => {
    const f = file([{ when: { operator: "rate", window: "1h", max: 2 }, action: { type: "RATE_LIMITED", message: "{{$count}} of {{$limit}}, wait {{$retry_after}}" } }]);
    expect(decide(f, {}, [paid({}, 1 / 48)]).decision).toBe("allow");
    expect(decide(f, {}, [paid({}, 1 / 48), paid({}, 1 / 48)])).toMatchObject({ decision: "block", message: "2 of 2, wait 1800" });
    expect(decide(f, {}, [paid({}, 1), paid({}, 1), paid({}, 1 / 48, { tool: "other" })]).decision).toBe("allow");
  });
  it("sums this call with the window, per vendor", () => {
    const when = { operator: "sum", field: "amount", window: "7d", max: 100, per: ["vendor"] };
    expect(hits(when, { amount: 40, vendor: "a" }, [paid({ amount: 60, vendor: "a" }), paid({ amount: 99, vendor: "b" })])).toBe(false);
    expect(hits(when, { amount: 41, vendor: "a" }, [paid({ amount: 60, vendor: "a" })])).toBe(true);
    expect(hits(when, { amount: 41, vendor: "a" }, [paid({ amount: 60, vendor: "a" }, 8)])).toBe(false);
  });
  it("does not let a negative or missing amount make room in a cap", () => {
    const when = { operator: "sum", field: "amount", window: "24h", max: 100 };
    expect(hits(when, { amount: -50 })).toBe(true);
    expect(hits(when, {})).toBe(true);
    expect(hits(when, { amount: 50 }, [paid({ amount: 90 }), paid({ amount: -90 })])).toBe(true);
  });
  it("spots a repeated call, whatever the key order, or a repeated ticket", () => {
    expect(hits({ operator: "repeat", window: "24h", max: 1 }, { a: 1, b: 2 }, [paid({ b: 2, a: 1 })])).toBe(true);
    expect(hits({ operator: "repeat", window: "24h", max: 1 }, { a: 1 }, [paid({ a: 2 })])).toBe(false);
    expect(hits({ operator: "repeat", window: "30d", max: 1, per: ["ticketId"] }, { ticketId: "t", x: 2 }, [paid({ ticketId: "t", x: 1 })])).toBe(true);
  });
  it("accepts only ticket ids that were really returned", () => {
    const when: PolicyCondition = { operator: "not", conditions: [{ field: "ticketId", operator: "returned_by", value: { tools: [TICKET], field: "ticketId" }, window: "7d" }] };
    const made = (over: Partial<PastCall> = {}) => [paid({}, 1, { tool: TICKET, response: { ticketId: "t1" }, ...over })];
    expect(hits(when, { ticketId: "t1" }, made())).toBe(false);
    expect(hits(when, { ticketId: "t2" }, made())).toBe(true);
    expect(hits(when, { ticketId: ["t1", "t2"] }, made())).toBe(true);
    expect(hits(when, {}, made())).toBe(true);
    expect(hits(when, { ticketId: "t1" }, made({ ok: false }))).toBe(true);
    expect(hits(when, { ticketId: "t1" }, made({ at: daysFrom(-8) }))).toBe(true);
    expect(hits(when, { ticketId: "t1" }, made({ tool: "other" }))).toBe(true);
  });
});

describe("failing closed", () => {
  it("throws on anything in the file it does not support, even for another tool", () => {
    const bad = (p: Partial<Policy>, over = {}) => () => decide(file([{ target: ["other"], ...p }], over));
    expect(bad({ when: { field: "a", operator: "sounds_like", value: 1 } })).toThrow('unknown operator "sounds_like"');
    expect(bad({ when: { operator: "all", conditions: [{ field: "a", operator: "matches", value: "x" }] } })).toThrow("unknown operator");
    expect(bad({ when: { field: "a", operator: "==", value: 1, ignore_case: true } as PolicyCondition })).toThrow("ignore_case");
    expect(bad({ action: { type: "MODIFY", message: "x" } })).toThrow("unknown action");
    expect(bad({ stage: "response" })).toThrow("stage");
    expect(bad({ when: { field: "a", operator: "in", value: { $list: "gone" } } })).toThrow("list");
    expect(bad({ when: { operator: "rate", window: "soon", max: 1 } })).toThrow("time window");
    expect(bad({}, { version: 1 })).toThrow("version 2");
    expect(() => decide(file([{ id: "x" }, { id: "x" }]))).toThrow("used twice");
  });
  it("blocks a call it cannot check", () => {
    const f = file([{ when: { field: "amount", operator: ">", value: 5 }, action: { type: "ALLOW" } }]);
    for (const args of [{}, { amount: "9" }, { amount: 1, body: { amount: 9 } }, { amount: 1, Amount: 9 }]) expect(decide(f, args)).toMatchObject({ decision: "block", policyId: "p0" });
    expect(hits({ field: "$env", operator: "==", value: "sandbox" }, { $env: "production" })).toBe(true);
  });
});

it("runs the tests written in a file", () => {
  const f = file([{
    when: { operator: "rate", window: "1h", max: 2 }, action: { type: "RATE_LIMITED", message: "slow down" },
    tests: [
      { name: "first", expect: "allow" },
      { name: "third", before: [{ tool: PAY, times: 2, ago: "10m" }], expect: "block" },
      { before: [{ tool: PAY, times: 2, ago: "2h" }], expect: "block" },
    ],
  }]);
  expect(runPolicyTests(f).map((r) => [r.name, r.got, r.ok])).toEqual([["first", "allow", true], ["third", "block", true], ["test 3", "allow", false]]);
});
