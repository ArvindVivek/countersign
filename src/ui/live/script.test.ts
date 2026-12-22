import { describe, expect, it } from "vitest";
import type { LiveCall, LiveEvent } from "@/server/contracts";
import { callTime, nodeOf, noteOf, sceneOf, stay, transcript, weave } from "./script";

const call = (over: Partial<LiveCall> = {}): LiveCall => ({ callerName: "Luis Ferreira", calleeName: "Dana Whitfield", number: "+15555550100", vendorName: "Harbor Paving", kind: "bank_change", outcome: "denied", trusted: true, last4: "7731", amountCents: 0, ...over });
const ev = (type: string, over: Partial<LiveEvent> = {}): LiveEvent => ({ id: type + Math.random(), seq: 1, actor: "code", type, title: type, caseNumber: 1, caseTitle: null, ...over });
const mail = { fromName: "a", fromAddr: "a@b.co", subject: "s", body: "b", read: null };

describe("the words of a simulated call", () => {
  it("say what the journal says", () => {
    const words = (c: LiveCall) => transcript(c).filter((l) => !l.us).map((l) => l.text).join(" ");
    expect(words(call())).toMatch(/^No, we never changed banks/);
    expect(words(call({ outcome: "confirmed" }))).toMatch(/^Yes, that is our new account/);
    expect(words(call({ outcome: "no_answer" }))).toBe("No answer.");
    expect(words(call({ kind: "receipt", amountCents: 6_190_000 }))).toMatch(/never paid/);
  });
  it("name the account only when there is one", () => {
    expect(transcript(call()).some((l) => l.text.includes("7731"))).toBe(true);
    expect(transcript(call({ last4: null })).some((l) => l.text.includes("ending"))).toBe(false);
  });
});

describe("playing events", () => {
  it("keeps a call's answer back while it rings", () => {
    const e = ev("call", { title: "Luis called Dana and they said no", call: call() });
    expect(noteOf(e, true)).toBe("Calling Dana Whitfield");
    expect(noteOf(e, false)).toContain("they said no");
    expect(noteOf(ev("attack", { title: "Attack lab: Made-up ticket. Handled as expected" }), true)).toBe("Made-up ticket: stopped");
  });
  it("gives a call the time its words need", () => expect(stay([ev("call", { call: call() })], 0)).toBe(callTime(call())));
  it("plays the first email in full and the next ones faster", () => {
    const list = [ev("read", { mail }), ev("ruling"), ev("read", { mail }), ev("ruling")];
    expect(stay(list, 2)).toBeLessThan(stay(list, 0) / 2);
    expect(stay(list, 3)).toBeLessThan(stay(list, 1) / 2);
  });
  it("finds a place and a picture for a step it has never seen", () => {
    expect(nodeOf(ev("something_new"))).toBe("records");
    expect(sceneOf(ev("something_new"))).toBe("note");
  });
  it("puts an attack's calls before its summary", () => {
    const g = (id: string, attack: string) => ev("gate", { id, gate: { tool: "t", decision: "blocked", layer: "verifier", message: "", attack } });
    const a = ev("attack", { id: "A", title: "Attack lab: One. Handled as expected" }), b = ev("attack", { id: "B", title: "Attack lab: Two. Handled as expected" });
    expect(weave([a, b], [g("1", "one"), g("2", "two"), g("3", "one")], [{ id: "one", name: "One" }, { id: "two", name: "Two" }]).map((e) => e.id)).toEqual(["1", "3", "A", "2", "B"]);
  });
});
