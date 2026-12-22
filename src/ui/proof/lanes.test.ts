import { describe, expect, it } from "vitest";
import { settle } from "@/core/settle";
import type { Contact, Evidence, Party } from "@/core/types";
import { buildBench, headline, type BenchCase } from "./lanes";

const KEY = "ven_a.account=acc_1", MAIL: Party = "mailbox:kyle@fake.test", LUIS: Party = "employee:per_luis", GOOD: Party = "phone:+15555550100", BAD: Party = "phone:+15555550199";
const contact = (id: string, value: string, origin: Contact["origin"], state: Contact["state"]): Contact =>
  ({ id, ownerId: "ven_a", channel: value.includes("@") ? "email" : "phone", value, label: id, origin, state, validFrom: "2025-03-10T00:00:00Z" });
const contacts = [contact("con_good", "+15555550100", "contract", "trusted"), contact("con_mail", "kyle@fake.test", "request", "unconfirmed"), contact("con_bad", "+15555550199", "request", "unconfirmed")];
const item = (id: string, forgers: Party[], more: Partial<Evidence> = {}): Evidence => ({ id, factKey: KEY, kind: "email", label: id, result: "confirmed", forgers, at: "2026-09-15T00:00:00Z", ...more });
const make = (evidence: Evidence[]): BenchCase => {
  const claim = { factKey: KEY, kind: "bank_change" as const, forgers: [MAIL] };
  return { claim, evidence, contacts, ruling: settle(claim, evidence, contacts), callContact: contacts[0], parties: [{ party: MAIL, name: "Kyle's mailbox", kindLabel: "Mailbox" }] };
};
const mail = [item("e1", [MAIL], { contactId: "con_mail" }), item("e2", [MAIL], { contactId: "con_mail", kind: "attachment" })];

describe("proof bench", () => {
  it("keeps an empty slot for the trusted call, in its own lane", () => {
    const b = buildBench(make(mail));
    expect(b.lanes.map((l) => l.key)).toEqual([MAIL, GOOD]);
    expect(b).toMatchObject({ slotLane: 1, slotFilled: false });
    expect(b.lanes[1].name).toBe("Whoever answers (555) 555-0100");
  });
  it("puts parties who share an item side by side, so both calls span their lanes", () => {
    const b = buildBench(make([...mail, item("bad", [BAD, LUIS], { kind: "phone_call", contactId: "con_bad" }), item("good", [GOOD, LUIS], { kind: "phone_call", contactId: "con_good", recordedCall: true, result: "denied" })]));
    const spans = Object.fromEntries(b.placed.map((p) => [p.item.id, p.span]));
    expect(spans).toMatchObject({ bad: 2, good: 2, e1: 1 });
    expect(b.slotFilled).toBe(true);
    expect(b.placed.every((p) => p.also.length === 0)).toBe(true);
  });
  it("never puts two items on the same spot", () => {
    const b = buildBench(make([...mail, item("bad", [BAD, LUIS], { kind: "phone_call", contactId: "con_bad" }), item("own", [LUIS])]));
    const cells = b.placed.flatMap((p) => Array.from({ length: p.span }, (_, i) => `${p.row}:${p.from + i}`));
    expect(new Set(cells).size).toBe(cells.length);
  });
  it("says one mailbox counts as one, and that a no outweighs it", () => {
    const one = make(mail);
    expect(headline(one, buildBench(one).lanes).lead).toBe("Two things agree. Both come from Kyle's mailbox, so that counts as one.");
    const no = make([...mail, item("good", [GOOD, LUIS], { contactId: "con_good", recordedCall: true, result: "denied" })]);
    expect(headline(no, buildBench(no).lanes).lead).toBe("A source we trust said no.");
  });
});
