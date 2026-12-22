import { sql } from "drizzle-orm";
import { connection } from "next/server";
import { db } from "@/db/client";

export async function GET() {
  await connection();
  let up = false;
  try { await (await db()).execute(sql`select 1 from countersign.workspaces limit 1`); up = true; }
  catch (e) { console.error("[health] database check failed", e); }
  return Response.json({
    ok: up, db: up ? "up" : "down", gateway: process.env.GATEWAY === "swytchcode" ? "swytchcode" : "local", reader: process.env.LLM_MODE === "live" ? "live" : "recorded",
  }, { status: up ? 200 : 503 });
}
