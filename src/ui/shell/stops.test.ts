import { describe, expect, it } from "vitest";
import { STORY } from "@/server/seed/story";
import { NAV_ITEMS } from "./nav";
import { STOPS, stopAt } from "./stops";

const none = { approval: null, change: null, unproven: null, lost: null };
const all = { approval: 1, change: 2, unproven: 3, lost: "p" };

describe("the guide", () => {
  it("runs every story step once, in order, and never asks for one that has not run", () => {
    expect(STOPS.flatMap((s) => s.act ?? [])).toEqual(STORY.map((s) => s.index));
    let ran = 0;
    for (const s of STOPS) { expect(s.need, s.id).toBe(ran); if (s.act !== undefined) ran++; }
  });
  it("visits each main place", () => {
    const seen = STOPS.map((s) => s.href(all).split("?")[0]);
    for (const p of ["/app", "/app/payments", "/app/vendors", "/app/agents", "/app/rules", "/app/lab", "/app/blocked", "/app/journal"]) expect(seen).toContain(p);
    expect(NAV_ITEMS.map((n) => n.href)).toEqual(expect.arrayContaining(["/app/agents", "/app/rules"]));
  });
  it("always has a page to open, even when a request is missing", () => {
    for (const s of STOPS) expect(s.href(none), s.id).toMatch(/^\/app/);
  });
  it("falls back when the company was restarted or the saved place makes no sense", () => {
    expect(stopAt(13, 0)).toBe(0);
    expect(stopAt(NaN, 3)).toBe(0);
    expect(stopAt(99, STORY.length)).toBe(STOPS.length - 1);
    expect(stopAt(2, 5)).toBe(2);
  });
});
