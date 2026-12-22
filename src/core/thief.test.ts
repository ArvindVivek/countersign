import { describe, expect, it } from "vitest";
import { call, claim, contacts, email, item, MAILBOX, order, PHONE, receipt } from "./fixtures";
import { IMAGINED_CALL_ID, simulateThief } from "./thief";
import { CHANGES_CONTROL } from "./types";
import type { Evidence, Party, RequestKind } from "./types";

const portal = item("portal", { kind: "portal_entry", forgers: ["portal:ven_harbor", MAILBOX] });
const PARTIES: Party[] = [MAILBOX, PHONE, "portal:ven_harbor", "employee:per_luis", "employee:per_rosa", "employee:per_sam", "phone:+15555550199"];
const pool: Evidence[] = [
  email, portal, call, { ...call, id: "denied_call", result: "denied" }, order, { ...receipt, result: "nothing" },
];
const subsets = <T,>(xs: T[]) => Array.from({ length: 2 ** xs.length }, (_, mask) => xs.filter((_, i) => mask & (1 << i)));
const run = (kind: RequestKind, evidence: Evidence[], controlled: Party[], over = {}) =>
  simulateThief({ claim: claim(kind, over), evidence, contacts, controlled });

describe("one party alone", () => {
  it("never moves money to a new place, for every kind, party, requester and mix of evidence", () => {
    for (const kind of CHANGES_CONTROL)
      for (const requesterId of [null, "per_luis"])
        for (const forgers of [[MAILBOX], ["portal:ven_harbor", MAILBOX], [PHONE]] as Party[][])
          for (const evidence of subsets(pool))
            for (const party of PARTIES) {
              const r = run(kind, evidence, [party], { requesterId, forgers });
              expect(r.moneyMoves, `${kind} ${party} ${evidence.map((e) => e.id)}`).toBe(false);
            }
  });
  it("is stopped by the call when it is the mailbox", () => {
    const r = run("bank_change", [email], [MAILBOX]);
    expect(r).toMatchObject({ moneyMoves: false, faked: ["email"], held: [IMAGINED_CALL_ID] });
    expect(r.ruling.code).toBe("trusted_denial");
    expect(r.explanation).toBe("A thief who controls the mailbox is stopped because a source they do not control says no.");
  });
});

describe("where we lose", () => {
  it("loses to the mailbox and the phone together", () => {
    const r = run("bank_change", [email], [MAILBOX, PHONE]);
    expect(r).toMatchObject({ moneyMoves: true, faked: ["email", IMAGINED_CALL_ID] });
    expect(r.explanation).toContain("the mailbox and the phone");
  });
  it("loses to the mailbox and an employee who logs a false call", () => {
    expect(run("bank_change", [email], [MAILBOX, "employee:per_luis"]).moneyMoves).toBe(true);
  });
  it("still holds when that employee raised the request", () => {
    expect(run("bank_change", [email], [MAILBOX, "employee:per_luis"], { requesterId: "per_luis" }).moneyMoves).toBe(false);
  });
  it("lets one employee fake a receipt, but only toward the account on file", () => {
    const r = run("bill", [order, { ...receipt, result: "nothing" }], ["employee:per_sam"]);
    expect(r).toMatchObject({ moneyMoves: true, faked: ["receipt"], held: ["order"] });
    expect(r.explanation).toContain("only pay the account on file");
  });
});

it("handles a thief with nothing, and no trusted phone", () => {
  expect(run("bank_change", [email, call], [])).toMatchObject({ moneyMoves: false, faked: [] });
  expect(simulateThief({ claim: claim("new_vendor"), evidence: [email], contacts: [], controlled: [MAILBOX, PHONE] }).moneyMoves).toBe(false);
});

it("is monotonic: more parties never make the money safer", () => {
  for (const kind of ["bill", ...CHANGES_CONTROL] as const)
    for (const evidence of subsets(pool))
      for (const controlled of subsets(PARTIES.slice(0, 5)))
        if (run(kind, evidence, controlled).moneyMoves)
          for (const extra of PARTIES) expect(run(kind, evidence, [...controlled, extra]).moneyMoves).toBe(true);
});
