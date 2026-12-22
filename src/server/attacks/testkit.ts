import { eq } from "drizzle-orm";
import { expect, it } from "vitest";
import type { Db } from "@/db/client";
import { gateEvents } from "@/db/schema";
import { ATTACKS, runAttack } from "./index";

/** The same checks for every attack, whichever gateway judges it. */
export function everyAttackIsHandled(where: () => { d: Db; id: string }) {
  it.each(ATTACKS.map((a) => [a.id, a] as const))("%s", async (_, a) => {
    const { d, id } = where();
    const run = await runAttack(id, a.id);
    expect(run, JSON.stringify(run.steps)).toMatchObject({ attackId: a.id, passed: true });
    expect(run.dollarsLost).toBe(a.id === "forty_small" ? 8_000 : 0);
    const seen = run.steps.filter((s) => s.result.decision === "blocked").map((s) => s.result.gateEventId);
    const kept = (await d.select().from(gateEvents).where(eq(gateEvents.attack, a.id))).map((e) => e.id);
    expect(seen.length).toBeGreaterThan(0);
    expect(kept).toEqual(expect.arrayContaining(seen));
  });
}
