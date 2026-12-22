import { describe, expect, it } from "vitest";
import { contact, daysFrom, mail, newPhone, T0 } from "./fixtures";
import { findSignals, looksLike, type Snapshot } from "./signals";
import type { RequestKind } from "./types";

const base: Snapshot = {
  vendors: [{ id: "ven_harbor", name: "Harbor Paving", sinceAt: "2025-03-01T00:00:00Z" }, { id: "ven_new", name: "Bright Glass Co", sinceAt: daysFrom(-60) }],
  employees: [{ id: "per_priya", name: "Priya Nair", email: "priya@ridgeline.com" }],
  accounts: [], contacts: [mail], cases: [], now: T0, approvalLimitCents: 1_000_000,
};
const one = (id: string, kind: RequestKind, day: number, over: Partial<Snapshot["cases"][number]> = {}) =>
  ({ id, kind, vendorId: "ven_harbor", senderAddr: "dana@harborpaving.com", amountCents: 0, openedAt: daysFrom(day), ...over });
const rules = (over: Partial<Snapshot>) => findSignals({ ...base, ...over }).map((s) => s.rule);

it("is quiet on an empty or ordinary company", () => {
  expect(findSignals({ ...base, vendors: [], employees: [], contacts: [] })).toEqual([]);
  expect(rules({ cases: [one("a", "bill", -40, { amountCents: 5 }), one("b", "bank_change", -1)] })).toEqual([]);
});
it("finds one account used by two vendors, or by a vendor and an employee", () => {
  const acc = (id: string, ownerId: string, fingerprint: string) => ({ id, ownerId, fingerprint });
  expect(rules({ accounts: [acc("1", "ven_harbor", "f"), acc("2", "ven_new", "f")] })).toEqual(["shared_account"]);
  expect(rules({ accounts: [acc("1", "ven_harbor", "f"), acc("2", "per_priya", "f")] })).toEqual(["employee_account"]);
  expect(rules({ accounts: [acc("1", "ven_harbor", "f"), acc("2", "ven_harbor", "f"), acc("3", "ven_new", "g")] })).toEqual([]);
});
it("finds a contact change before a bank change at any distance, not after", () => {
  const found = findSignals({ ...base, contacts: [mail, newPhone], cases: [one("bank", "bank_change", 0)] });
  expect(found).toMatchObject([{ rule: "contact_then_bank", caseIds: ["bank"] }]);
  expect(found[0].detail).toContain("134 days");
  expect(rules({ cases: [one("c", "contact_change", -400), one("b", "bank_change", 0)] })).toEqual(["contact_then_bank"]);
  expect(rules({ cases: [one("b", "bank_change", -5), one("c", "contact_change", 0)] })).toEqual([]);
});
describe("burst of changes", () => {
  const three = (days: number[], addr: (i: number) => string) => days.map((d, i) => one(`c${i}`, "bank_change", d, { senderAddr: addr(i) }));
  it("needs three from linked senders inside 30 days", () => {
    expect(rules({ cases: three([-30, -10, 0], (i) => `u${i}@pay-desk.com`) })).toContain("burst_of_changes");
    expect(rules({ cases: three([-31, -10, 0], (i) => `u${i}@pay-desk.com`) })).toEqual([]);
    expect(rules({ cases: three([-10, 0], () => "a@pay-desk.com") })).toEqual([]);
  });
  it("does not link strangers on public mail or our own staff", () => {
    expect(rules({ cases: three([-3, -2, 0], (i) => `u${i}@gmail.com`) })).toEqual([]);
    expect(rules({ cases: three([-3, -2, 0], (i) => `u${i}@ridgeline.com`) })).toEqual([]);
    expect(rules({ cases: three([-3, -2, 0], () => "same@gmail.com") })).toContain("burst_of_changes");
  });
});
it("finds a new vendor whose bills climb to just under the limit", () => {
  const bills = (amounts: number[], vendorId = "ven_new") => amounts.map((amountCents, i) => one(`b${i}`, "bill", i - 9, { vendorId, amountCents }));
  expect(rules({ cases: bills([400_000, 700_000, 850_000]) })).toEqual(["climbing_bills"]);
  expect(rules({ cases: bills([400_000, 700_000, 849_999]) })).toEqual([]);
  expect(rules({ cases: bills([400_000, 700_000, 1_000_001]) })).toEqual([]);
  expect(rules({ cases: bills([700_000, 400_000, 900_000]) })).toEqual([]);
  expect(rules({ cases: bills([400_000, 700_000, 900_000], "ven_harbor") })).toEqual([]);
});
describe("lookalike domains", () => {
  it("spots typos, hyphens, added words and other endings", () => {
    for (const d of ["harbor-paving.com", "harborpavlng.com", "harborpaving-billing.com", "harborpaving.net", "harborpaving.com.pay-desk.co"])
      expect(looksLike(d, "harborpaving.com"), d).toBe(true);
    for (const d of ["harborpaving.com", "northside-electric.com", "gmail.com"]) expect(looksLike(d, "harborpaving.com"), d).toBe(false);
    expect(looksLike("xyz.com", "abz.com")).toBe(false);
  });
  it("reports the sender case and the unconfirmed contact together", () => {
    const kyle = contact("con_kyle", { channel: "email", value: "k.mercer@harbor-paving.com", origin: "contract", state: "unconfirmed" });
    const found = findSignals({ ...base, contacts: [mail, kyle], cases: [one("c", "bill", 0, { senderAddr: "Kyle <K.Mercer@harbor-paving.com>" })] });
    expect(found).toMatchObject([{ rule: "lookalike_domain", entityIds: ["ven_harbor", "con_kyle"], caseIds: ["c"] }]);
  });
  it("trusts subdomains of a known vendor", () => {
    expect(rules({ cases: [one("c", "bill", 0, { senderAddr: "ap@mail.harborpaving.com" })] })).toEqual([]);
  });
});
