import { expect, it } from "vitest";
import { traceChain, trustedPhone } from "./chain";
import { contact, contacts, newPhone, phone } from "./fixtures";

it("follows a confirmed contact back to the contract", () => {
  const next = contact("next", { origin: "request", confirmedThroughId: "con_phone" });
  const r = traceChain("next", [phone, next]);
  expect(r.unbroken).toBe(true);
  expect(r.links.map((l) => l.contact.id)).toEqual(["next", "con_phone"]);
  expect(r.useInstead).toBeUndefined();
});
it("breaks at the unconfirmed contact and offers the contract phone", () => {
  expect(traceChain("con_new", contacts)).toMatchObject({ unbroken: false, brokenAt: "con_new", useInstead: "con_phone" });
});
it("does not repair a chain when a later contact is trusted", () => {
  const later = contact("later", { origin: "request", confirmedThroughId: "con_new" });
  expect(traceChain("later", [...contacts, later])).toMatchObject({ unbroken: false, brokenAt: "con_new", useInstead: "con_phone" });
});
it("breaks on a trusted contact that only a request vouches for", () => {
  expect(traceChain("x", [contact("x", { origin: "request" })])).toMatchObject({ unbroken: false, brokenAt: "x" });
});
it("breaks on ended, revoked, missing and borrowed parents", () => {
  const child = contact("child", { confirmedThroughId: "p" });
  for (const bad of [{ validTo: "2026-01-01T00:00:00Z" }, { state: "revoked" as const }])
    expect(traceChain("child", [child, contact("p", bad)])).toMatchObject({ unbroken: false, brokenAt: "p" });
  expect(traceChain("child", [child])).toMatchObject({ unbroken: false, brokenAt: "child" });
  expect(traceChain("child", [child, contact("p", { ownerId: "ven_other" })]).unbroken).toBe(false);
});
it("stops on cycles, including a contact that confirms itself", () => {
  const a = contact("a", { confirmedThroughId: "b" }), b = contact("b", { confirmedThroughId: "a" });
  expect(traceChain("a", [a, b])).toMatchObject({ unbroken: false, brokenAt: "b" });
  expect(traceChain("s", [contact("s", { confirmedThroughId: "s" })]).unbroken).toBe(false);
});
it("handles an unknown contact and an empty list", () => {
  expect(traceChain("nope", [])).toEqual({ unbroken: false, links: [], brokenAt: "nope" });
  expect(trustedPhone("ven_harbor", [])).toBeNull();
});
it("picks only this owner's trusted phones, closest to the start", () => {
  const second = contact("second", { origin: "request", confirmedThroughId: "con_phone" });
  expect(trustedPhone("ven_harbor", [newPhone, second, phone, contact("o", { ownerId: "ven_x" })])?.id).toBe("con_phone");
  expect(trustedPhone("ven_harbor", [newPhone])).toBeNull();
});
