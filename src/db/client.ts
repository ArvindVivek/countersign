import { drizzle as drizzlePg } from "drizzle-orm/postgres-js";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { mkdirSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import postgres from "postgres";
import * as schema from "./schema";

export type Db = PgDatabase<PgQueryResultHKT, typeof schema>;
const slot = globalThis as unknown as { __countersignDb?: Promise<Db> };

function migrationSql(): string[] {
  const dir = path.join(process.cwd(), "drizzle");
  return readdirSync(dir).filter((f) => f.endsWith(".sql")).sort().map((f) => readFileSync(path.join(dir, f), "utf8"));
}

/** In-process Postgres for local work and tests: no server, no account. `memory` gives each test a clean copy. */
export async function openLocal(target: "memory" | "disk"): Promise<Db> {
  const { PGlite } = await import("@electric-sql/pglite");
  const { drizzle } = await import("drizzle-orm/pglite");
  const dir = path.join(process.cwd(), ".data", "pg");
  if (target === "disk") mkdirSync(path.dirname(dir), { recursive: true });
  const pg = target === "disk" ? new PGlite(dir) : new PGlite();
  const found = await pg.query<{ n: number }>("select count(*)::int as n from information_schema.schemata where schema_name = 'countersign'");
  if (!found.rows[0].n) for (const sql of migrationSql()) await pg.exec(sql);
  return drizzle(pg, { schema }) as unknown as Db;
}

/** Hosted Postgres when DATABASE_URL is set, otherwise the local copy, which LOCAL_DB=memory throws away on exit. One connection per process. */
export function db(): Promise<Db> {
  slot.__countersignDb ??= process.env.DATABASE_URL
    ? Promise.resolve(drizzlePg(postgres(process.env.DATABASE_URL, { prepare: false, max: 4 }), { schema }) as unknown as Db)
    : openLocal(process.env.LOCAL_DB === "memory" ? "memory" : "disk");
  return slot.__countersignDb;
}
