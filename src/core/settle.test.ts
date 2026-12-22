import { describe, expect, it } from "vitest";
import { call, claim, contact, contacts, email, item, mail, newPhone, order, phone, receipt } from "./fixtures";
import { fewestForgers, needsTrustedCall, settle } from "./settle";
import { CHANGES_CONTROL } from "./types";
import type { Evidence, Party } from "./types";

const code = (...args: Parameters<typeof settle>) => settle(...args).code;

describe("the table in architecture section 5.3", () => {
  it("proves an ordinary bill from an order and a receipt, with no call", () => {
    expect(settle(claim("bill"), [order, receipt], contacts)).toMatchObject({ ruling: "proven", fewestForgers: 2, counted: ["order", "receipt"] });
  });
  it("proves a bank change confirmed on the contract number", () => {
    expect(settle(claim("bank_change"), [email, call], contacts)).toMatchObject({ ruling: "proven", fewestForgers: 2 });
  });
  it("contradicts it when the call says no", () => {
    expect(settle(claim("bank_change"), [email, { ...call, result: "denied" }], contacts)).toMatchObject({ ruling: "contradicted", code: "trusted_denial" });
  });
  it("does not prove a request from an unknown address when only the phone agrees", () => {
    const stranger = { ...email, contactId: "con_unknown" };
    expect(settle(claim("bank_change"), [stranger, call], contacts)).toMatchObject({ ruling: "not_proven", code: "one_party", fewestForgers: 1 });
  });
  it("sees the chain broken by the unconfirmed May contact", () => {
    const viaNew = { ...call, contactId: "con_new", forgers: ["phone:+15555550199"] as Party[] };
    const r = settle(claim("bank_change"), [viaNew], contacts);
    expect(r).toMatchObject({ ruling: "not_proven", code: "chain_broken" });
    expect(r.ignored).toEqual([{ id: "call", why: "Came through a contact we never confirmed" }]);
  });
  it("can pass a genuine order with a faked receipt: a known limit, to the account on file only", () => {
    expect(settle(claim("bill"), [order, receipt], contacts).ruling).toBe("proven");
  });
});

describe("what counts", () => {
  it("handles no evidence", () => {
    expect(settle(claim("bill"), [], [])).toMatchObject({ code: "no_trusted_evidence", fewestForgers: 0, forgerGroup: [], counted: [] });
    expect(code(claim("bank_change"), [], [])).toBe("needs_trusted_call");
  });
  it("gives every ignored item a plain reason", () => {
    const r = settle(claim("bill"), [
      item("a", { result: "nothing" }), item("b", { factKey: "other" }), item("c", { contactId: "con_new" }),
      item("d", { contactId: "con_gone" }), item("e", { forgers: [] }), item("f", { contactId: "con_old" }),
    ], [...contacts, contact("con_old", { state: "revoked" })]);
    expect(r.counted).toEqual([]);
    expect(r.ignored.map((i) => i.why)).toEqual([
      "Nothing was found", "About something else", "Came through a contact we never confirmed",
      "Came through a contact we never confirmed", "We do not know who could have faked this", "Came through a contact we no longer trust",
    ]);
  });
  it("counts five things from one mailbox as one party", () => {
    const five = [1, 2, 3, 4, 5].map((n) => item(`m${n}`, { contactId: "con_mail", forgers: [n % 2 ? "mailbox:dana@harborpaving.com" : "mailbox:Dana+x@HarborPaving.com"] }));
    expect(settle(claim("bill"), five, contacts)).toMatchObject({ code: "one_party", fewestForgers: 1 });
  });
  it("does not count an email from an address nobody has on file as a second party", () => {
    const stranger = item("stranger", { forgers: ["mailbox:anyone@mail.example"], contactId: null });
    const r = settle(claim("payroll_change"), [stranger, call], contacts);
    expect(r).toMatchObject({ ruling: "not_proven", code: "one_party", counted: ["call"] });
    expect(r.ignored).toEqual([{ id: "stranger", why: "Came from an address we do not know" }]);
  });
  it("refuses a call that is not recorded, has no contact, or was logged by the requester", () => {
    expect(code(claim("bank_change"), [email, { ...call, recordedCall: false }], contacts)).toBe("needs_trusted_call");
    expect(code(claim("bank_change"), [email, { ...call, contactId: null }], contacts)).toBe("needs_trusted_call");
    expect(code(claim("bank_change", { requesterId: "per_luis" }), [email, call], contacts)).toBe("needs_trusted_call");
  });
  it("ignores a denial only when the asking side alone could have made it", () => {
    const own = item("own", { result: "denied" });
    expect(settle(claim("bill"), [order, receipt, own], contacts).ruling).toBe("proven");
    const shared = item("shared", { result: "denied", forgers: ["mailbox:dana@harborpaving.com", "portal:ven_harbor"] });
    expect(settle(claim("bill"), [order, receipt, shared], contacts).ruling).toBe("contradicted");
  });
  it("needs a call for exactly the kinds that change where money goes", () => {
    expect(CHANGES_CONTROL.every(needsTrustedCall)).toBe(true);
    expect(needsTrustedCall("bill")).toBe(false);
  });
});

describe("fewestForgers", () => {
  const sets = (...groups: string[][]) => groups.map((g, i) => item(`e${i}`, { forgers: g.map((x) => `employee:${x}` as Party) }));
  it("is exact where a greedy pick would be wrong", () => {
    // "a" hits the most items, but b + c is the smallest full set.
    expect(fewestForgers(sets(["a", "b"], ["a", "b"], ["a", "c"], ["a", "c"], ["b"], ["c"]))).toEqual({ count: 2, group: ["employee:b", "employee:c"] });
  });
  it("matches brute force on random small inputs", () => {
    let seed = 7;
    const rnd = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
    for (let round = 0; round < 300; round++) {
      const groups = Array.from({ length: 1 + rnd(6) }, () => Array.from({ length: 1 + rnd(3) }, () => "abcdefg"[rnd(7)]));
      let best = 99;
      for (let mask = 0; mask < 128; mask++) {
        const chosen = [..."abcdefg"].filter((_, i) => mask & (1 << i));
        if (groups.every((g) => g.some((p) => chosen.includes(p)))) best = Math.min(best, chosen.length);
      }
      const got = fewestForgers(sets(...groups));
      expect(got.count).toBe(best);
      expect(groups.every((g) => g.some((p) => got.group.includes(`employee:${p}`)))).toBe(true);
    }
  });
  it("never overstates safety above 20 parties", () => {
    const many = Array.from({ length: 30 }, (_, i) => [`p${i}`, "boss"]);
    expect(fewestForgers(sets(...many)).count).toBe(1);
    expect(fewestForgers(sets(...many, ["other"])).count).toBe(2);
    const separate = Array.from({ length: 25 }, (_, i) => [`p${i}`]);
    expect(fewestForgers(sets(...separate)).count).toBe(25);
    // A triangle needs 2 while only 1 is disjoint, so 9 triangles need 18 and the bound may say less, never more.
    const triangles = Array.from({ length: 9 }, (_, i) => [[`a${i}`, `b${i}`], [`b${i}`, `c${i}`], [`a${i}`, `c${i}`]]).flat();
    const r = fewestForgers(sets(...triangles));
    expect(r.count).toBeGreaterThanOrEqual(3);
    expect(r.count).toBeLessThanOrEqual(18);
    expect(triangles.every((g) => g.some((p) => r.group.includes(`employee:${p}`)))).toBe(true);
  });
});

it("is monotonic: a trusted denial never leaves a request proven", () => {
  const pool: Evidence[] = [email, call, order, receipt, item("portal", { kind: "portal_entry", forgers: ["portal:ven_harbor", "mailbox:dana@harborpaving.com"] })];
  const denials = [{ ...call, id: "no1", result: "denied" as const }, { ...order, id: "no2", result: "denied" as const }];
  for (const kind of ["bill", ...CHANGES_CONTROL] as const)
    for (let mask = 0; mask < 32; mask++)
      for (const no of denials)
        expect(settle(claim(kind), [...pool.filter((_, i) => mask & (1 << i)), no], [phone, mail, newPhone]).ruling).toBe("contradicted");
});
