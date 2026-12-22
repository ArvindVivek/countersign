import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import type { PgTable } from "drizzle-orm/pg-core";
import { db } from "@/db/client";
import * as t from "@/db/schema";
import { newId } from "@/server/ids";
import { buildCompany, type CompanyRows } from "./build";

/** Sandbox account ids by short vendor id. Missing file means the practice bank is used instead. */
function stripeAccounts(): Record<string, string> {
  const file = path.join(process.cwd(), "swytchcode", "stripe-accounts.json");
  if (!existsSync(file)) return {};
  const raw = JSON.parse(readFileSync(file, "utf8")) as Record<string, unknown>;
  return Object.fromEntries(Object.entries(raw).filter((e): e is [string, string] => typeof e[1] === "string"));
}

/** Postgres allows 65,535 values per statement, so long tables go in slices. */
const SLICE = 400;
const ORDER: (keyof CompanyRows)[] = ["workspaces", "people", "vendors", "contacts", "accounts", "orders", "receipts", "messages", "cases", "evidence", "facts", "tickets", "payments", "gateEvents", "journal"];

/** Opens a full copy of the practice company and returns its id. */
export async function createWorkspace(opts: { name?: string; mode?: "demo" | "live" } = {}): Promise<string> {
  const id = newId("ws");
  const rows = buildCompany(id, { ...opts, stripe: stripeAccounts() });
  const d = await db();
  await d.transaction(async (tx) => {
    for (const name of ORDER)
      for (let i = 0; i < rows[name].length; i += SLICE) await tx.insert(t[name] as PgTable).values(rows[name].slice(i, i + SLICE) as Record<string, unknown>[]);
  });
  // Swytchcode only honors tickets it has seen, so the one seeded ticket still waiting for a person is announced to it.
  if (process.env.GATEWAY === "swytchcode") {
    const { gateway } = await import("@/server/gateway");
    for (const x of rows.tickets.filter((k) => k.state === "issued")) {
      const res = await gateway().createTicket({ workspaceId: id, caseId: x.caseId }, { caseId: x.caseId });
      if (res.decision !== "allowed") console.error("[seed] the open ticket was not announced:", res.message);
    }
  }
  return id;
}
