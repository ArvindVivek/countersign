import { expect, it } from "vitest";
import { contact } from "./fixtures";
import type { Fact } from "./types";
import { unwind, type UnwindGraph } from "./unwind";

const fact = (id: string, key: string, value: string, dependsOn: string[] = []): Fact =>
  ({ id, key, value, dependsOn, state: "active", evidenceIds: [], validFrom: "2026-05-01T00:00:00Z" });
const pay = (id: string, accountId: string, state: string, amountCents: number) => ({ id, label: id, accountId, state, amountCents });
const graph: UnwindGraph = {
  facts: [fact("f_contact", "ven_harbor.contact=kyle", "kyle"), fact("f_bank", "ven_harbor.account=acc_7731", "ending 7731", ["f_contact"]), fact("f_other", "x", "y")],
  contacts: [contact("kyle"), contact("kyle_phone", { confirmedThroughId: "kyle" }), contact("dana")],
  accounts: [
    { id: "acc_7731", label: "7731", ownerId: "ven_harbor", basedOnContactId: "kyle", factId: "f_bank" },
    { id: "acc_0142", label: "0142", ownerId: "ven_harbor", basedOnContactId: "dana" },
  ],
  payments: [pay("p1", "acc_7731", "sent", 4820000), pay("p2", "acc_7731", "waiting", 6190000), pay("p3", "acc_7731", "arrived", 1), pay("p4", "acc_0142", "sent", 5)],
};

it("walks from a false contact to every payment that rested on it, once each", () => {
  const items = unwind({ kind: "contact", id: "kyle", label: "Kyle" }, graph);
  expect(items.map((i) => [i.id, i.because, i.depth, i.action])).toEqual([
    ["acc_7731", "kyle", 1, "no_longer_trusted"], ["kyle_phone", "kyle", 1, "no_longer_trusted"], ["f_contact", "kyle", 1, "no_longer_trusted"],
    ["p1", "acc_7731", 2, "recall"], ["p2", "acc_7731", 2, "freeze"], ["p3", "acc_7731", 2, "review"], ["f_bank", "acc_7731", 2, "no_longer_trusted"],
  ]);
  expect(items.find((i) => i.id === "p1")?.amountCents).toBe(4820000);
});
it("reaches the same payments from the false fact or the account", () => {
  for (const root of [{ kind: "fact", id: "f_contact", label: "" }, { kind: "account", id: "acc_7731", label: "" }] as const) {
    const ids = unwind(root, graph).map((i) => i.id);
    expect(ids).toEqual(expect.arrayContaining(["p1", "p2", "p3"]));
    expect(ids).not.toContain("p4");
    expect(ids).not.toContain(root.id);
    expect(new Set(ids).size).toBe(ids.length);
  }
});
it("survives facts that depend on each other, and an empty graph", () => {
  const loop = { facts: [fact("a", "a", "1", ["b"]), fact("b", "b", "2", ["a"])], contacts: [], accounts: [], payments: [] };
  expect(unwind({ kind: "fact", id: "a", label: "a" }, loop).map((i) => i.id)).toEqual(["b"]);
  expect(unwind({ kind: "fact", id: "a", label: "a" }, { facts: [], contacts: [], accounts: [], payments: [] })).toEqual([]);
});
