import { expect, it } from "vitest";
import { compareTicket, ticketFingerprint } from "./ticket";
import type { TicketFields } from "./types";

const ticket: TicketFields = { caseId: "c", vendorId: "v", accountId: "a", amountCents: 10_000, orderId: null, firstPayment: false, factIds: ["f2", "f1"] };

it("has a stable fingerprint that every field changes", () => {
  const print = ticketFingerprint(ticket);
  expect(print).toMatch(/^[0-9a-f]{64}$/);
  expect(ticketFingerprint({ ...ticket, factIds: ["f1", "f2"] })).toBe(print);
  expect(ticket.factIds).toEqual(["f2", "f1"]);
  const changed: Partial<TicketFields>[] = [
    { caseId: "x" }, { vendorId: "x" }, { accountId: "x" }, { amountCents: 1 }, { orderId: "x" }, { firstPayment: true }, { factIds: ["f1"] },
  ];
  for (const over of changed) expect(ticketFingerprint({ ...ticket, ...over })).not.toBe(print);
});
it("refuses a real $100 ticket used for $5,000", () => {
  expect(compareTicket(ticket, { ...ticket })).toEqual({ ok: true, mismatches: [] });
  expect(compareTicket(ticket, { ...ticket, amountCents: 500_000 })).toEqual({ ok: false, mismatches: [{ field: "amountCents", ticket: 10_000, asked: 500_000 }] });
  expect(compareTicket(ticket, { vendorId: "x", accountId: "y", amountCents: "10000" as unknown as number }).mismatches).toHaveLength(3);
});
