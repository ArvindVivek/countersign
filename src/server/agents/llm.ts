import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { db } from "@/db/client";
import { modelCalls } from "@/db/schema";
import { newId } from "@/server/ids";
import { mayAskModel } from "@/server/limits";

export type AgentName = "reader" | "investigator" | "planner" | "reporter";
export type CallMode = "live" | "recorded" | "rules";
export interface CompleteInput<T> {
  workspaceId: string; caseId?: string | null; agent: AgentName; model?: string;
  system: string; user: string; schema: z.ZodType<T>; maxTokens: number;
  /** The same job done by plain code. Used when there is no recording, no key, or the model fails. */
  rules: () => T | Promise<T>;
}
interface Reply { output: unknown; inputTokens: number; outputTokens: number }

const TIMEOUT_MS = 20_000;
const ATTEMPTS = 2;
const DEFAULT_MODEL = "gemma-4-31b-it";
const DEFAULT_BASE = "https://api.prod.adaptionlabs.ai/api/v1";

/** A company that must keep its mail in house can run the trained Reader itself. The other three agents never see the email's text. */
const ownReader = (agent: AgentName) => (agent === "reader" && process.env.READER_BASE_URL) || null;
export const agentModel = (agent: AgentName) => (agent === "reader" ? process.env.READER_MODEL : process.env.AGENT_MODEL) || DEFAULT_MODEL;
const fixturePath = (agent: string, system: string, user: string, model: string) =>
  path.join(process.cwd(), "fixtures", "llm", agent, `${createHash("sha256").update(system + user + model).digest("hex")}.json`);

async function callLive(i: CompleteInput<unknown>, model: string): Promise<Reply> {
  const { ChatOpenAI } = await import("@langchain/openai");
  const own = ownReader(i.agent);
  const llm = new ChatOpenAI({
    model, temperature: 0, maxTokens: i.maxTokens, timeout: TIMEOUT_MS, maxRetries: 0,
    apiKey: own ? process.env.READER_API_KEY || "none" : process.env.ADAPTION_API_KEY, configuration: { baseURL: own ?? (process.env.ADAPTION_BASE_URL || DEFAULT_BASE) },
  });
  const schema = z.toJSONSchema(i.schema) as Record<string, unknown>;
  delete schema.$schema;
  const res = await llm.withStructuredOutput(schema, { name: i.agent, method: "jsonSchema", strict: true, includeRaw: true })
    // Raw training rows have one prompt column, so the trained model learned its instructions at the top of the user turn.
    .invoke(own ? [["user", `${i.system}\n\n${i.user}`]] : [["system", i.system], ["user", i.user]]);
  const usage = (res.raw as { usage_metadata?: { input_tokens: number; output_tokens: number } }).usage_metadata;
  return { output: i.schema.parse(res.parsed), inputTokens: usage?.input_tokens ?? 0, outputTokens: usage?.output_tokens ?? 0 };
}

/** One model call with an honest label: every call leaves a model_calls row that says live, recorded or rules. */
export async function complete<T>(i: CompleteInput<T>): Promise<{ output: T; mode: CallMode }> {
  const model = i.model ?? agentModel(i.agent);
  const file = fixturePath(i.agent, i.system, i.user, model);
  const started = performance.now();
  let reply: Reply | null = null;
  let mode: CallMode = "rules", asked = false;

  // "live" always asks the model. "auto" asks only for text it has no saved answer to, so the guided story costs nothing to replay.
  const setting = process.env.LLM_MODE;
  if (setting !== "live") {
    const saved = await readFile(file, "utf8").then((t) => JSON.parse(t) as Reply, () => null);
    if (saved && i.schema.safeParse(saved.output).success) { reply = saved; mode = "recorded"; }
  }
  if (!reply && (setting === "live" || setting === "auto") && (await mayAskModel(i.workspaceId))) {
    for (let n = 0; n < ATTEMPTS && !reply && (ownReader(i.agent) || process.env.ADAPTION_API_KEY); n++) {
      asked = true;
      try { reply = await callLive(i as CompleteInput<unknown>, model); mode = "live"; }
      catch (e) { console.error(`[${i.agent}] model call ${n + 1} of ${ATTEMPTS} failed:`, e instanceof Error ? e.message.slice(0, 300) : e); }
    }
    if (reply && process.env.LLM_RECORD === "1") {
      await mkdir(path.dirname(file), { recursive: true });
      await writeFile(file, `${JSON.stringify({ model, ...reply }, null, 2)}\n`);
    }
  }

  const output = reply ? i.schema.parse(reply.output) : await i.rules();
  await (await db()).insert(modelCalls).values({
    id: newId("mc"), workspaceId: i.workspaceId, caseId: i.caseId ?? null, agent: i.agent, model: mode === "rules" && !asked ? "rules" : model, mode, // A failed call keeps the model's name, so it still counts against the limits.
    inputTokens: reply?.inputTokens ?? 0, outputTokens: reply?.outputTokens ?? 0, ms: Math.round(performance.now() - started),
  });
  return { output, mode };
}
