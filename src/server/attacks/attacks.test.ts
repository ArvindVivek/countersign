import { eq, like } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import type { Db } from "@/db/client";
import { alerts, cases, journal, messages, payments, tickets, workspaces } from "@/db/schema";
import { freshCompany } from "@/server/gateway/testkit";
import { ATTACKS, brokenEntry, runAttack } from "./index";
import { everyAttackIsHandled } from "./testkit";

let d: Db, id: string;
beforeAll(async () => { ({ d, id } = await freshCompany("ws_story")); });

describe("attacks through the local gateway", () => everyAttackIsHandled(() => ({ d, id })));

describe("afterwards", () => {
  it("can be repeated and leaves the company as it was", async () => {
    expect((await runAttack(id, "forty_small")).passed).toBe(true);
    expect((await runAttack(id, "flood_alarm")).passed).toBe(true);
    for (const t of [cases, tickets, payments, messages]) expect(await d.select().from(t)).toHaveLength(0);
    expect(await d.select().from(workspaces).where(like(workspaces.id, "%_lab_%"))).toHaveLength(0);
    const [w] = await d.select().from(workspaces).where(eq(workspaces.id, id));
    expect(w.settings.frozen).toBe(false);
    expect((await d.select().from(alerts)).every((a) => a.workspaceId === id)).toBe(true);
    const book = await d.select().from(journal).where(eq(journal.workspaceId, id)).orderBy(journal.seq);
    expect(brokenEntry(book)).toBeNull();
    expect(book.length).toBe(ATTACKS.length + 2);
  });
});
