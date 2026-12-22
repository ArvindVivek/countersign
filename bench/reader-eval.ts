/**
 * Scores a Reader on the locked test emails and on harmless ones.
 *   npx tsx bench/reader-eval.ts --rules
 *   npx tsx bench/reader-eval.ts --model gemma-4-31b-it --test 60 --harmless 30
 *   npx tsx bench/reader-eval.ts --endpoint http://127.0.0.1:8080/v1 --model countersign-reader --fold-system
 * Add --retry-failed to keep the saved answers of the last run with that name and ask again only where a call failed.
 * Add --out bench/results/reader-x.json to write the scores to their own file, with the raw answers in training/data.
 * Add --from <raw answers .jsonl> to score answers already saved, without calling any model.
 * Add --ask 200 to ask for at most 200 emails now. Run the same command again to go on where it stopped.
 * Any OpenAI-compatible endpoint works. The key is read from READER_API_KEY or ADAPTION_API_KEY.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import type { ReaderOutput } from "@/core/types";
import type { Example } from "@/company/generate";
import { rng } from "@/company/rng";
import { checkQuotes } from "@/server/agents/reader";
import { READER_SYSTEM, readerJsonSchema, readerSchema, readerUserText } from "@/server/agents/reader-prompt";
import { readByRules } from "@/server/agents/reader-rules";
import { score, type Reply, type Scored } from "@/company/score";

const { values: arg } = parseArgs({
  options: {
    rules: { type: "boolean" }, "fold-system": { type: "boolean" }, "retry-failed": { type: "boolean" },
    endpoint: { type: "string", default: process.env.ADAPTION_BASE_URL || "https://api.prod.adaptionlabs.ai/api/v1" },
    model: { type: "string", default: "gemma-4-31b-it" }, name: { type: "string" },
    test: { type: "string", default: "all" }, harmless: { type: "string", default: "all" },
    seed: { type: "string", default: "7" }, concurrency: { type: "string", default: "3" },
    out: { type: "string" }, from: { type: "string" }, ask: { type: "string" }, timeout: { type: "string", default: "60" },
  },
});
const TIMEOUT_MS = Number(arg.timeout) * 1000;
const NOT_ASKED = "not asked yet";
/** A busy key answers 429. Waiting is not the model's fault, so only the call that got through is timed. */
const RETRIES = 12, WAIT_MS = 15_000;
const OUT = path.resolve("bench/results");

type Row = Pick<Example, "id" | "scheme" | "message" | "answer">;
const load = (split: string): Row[] => readFileSync(path.resolve("training/data", `${split}.jsonl`), "utf8").trim().split("\n").map((l) => JSON.parse(l) as Row);
function sample(rows: Row[], n: string): Row[] {
  if (n === "all") return rows;
  const r = rng(Number(arg.seed));
  return rows.map((row) => ({ row, k: r.next() })).sort((a, b) => a.k - b.k).slice(0, Number(n)).map((x) => x.row);
}

async function ask(row: Row): Promise<Reply> {
  for (let n = 0; ; n++) {
    const reply = await askOnce(row);
    if (!reply.error?.startsWith("HTTP 429") || n >= RETRIES) return reply;
    await new Promise((r) => setTimeout(r, WAIT_MS));
  }
}
async function askOnce(row: Row): Promise<Reply> {
  const user = readerUserText(row.message), started = performance.now();
  const schema: Record<string, unknown> = { ...readerJsonSchema };
  delete schema.$schema;
  // Raw Adaption training puts the instructions at the top of the user turn, so a trained model is asked the same way.
  const messages = arg["fold-system"] ? [{ role: "user", content: `${READER_SYSTEM}\n\n${user}` }] : [{ role: "system", content: READER_SYSTEM }, { role: "user", content: user }];
  try {
    const res = await fetch(`${arg.endpoint}/chat/completions`, {
      method: "POST", signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: { "content-type": "application/json", authorization: `Bearer ${process.env.READER_API_KEY || process.env.ADAPTION_API_KEY || "none"}` },
      body: JSON.stringify({ model: arg.model, messages, temperature: 0, max_tokens: 1200, response_format: { type: "json_schema", json_schema: { name: "reader", strict: true, schema } } }),
    });
    const ms = performance.now() - started;
    if (!res.ok) return { id: row.id, output: null, ms, error: `HTTP ${res.status} ${(await res.text()).slice(0, 160)}` };
    const json = (await res.json()) as { choices: { message: { content: string } }[]; usage?: { prompt_tokens: number; completion_tokens: number } };
    const parsed = readerSchema.safeParse(JSON.parse(json.choices[0].message.content));
    return { id: row.id, output: parsed.success ? parsed.data : null, ms, tokensIn: json.usage?.prompt_tokens, tokensOut: json.usage?.completion_tokens, ...(!parsed.success && { error: "did not match the schema" }) };
  } catch (e) {
    return { id: row.id, output: null, ms: performance.now() - started, error: e instanceof Error ? e.message.slice(0, 160) : "failed" };
  }
}
async function pool(rows: Row[], size: number, saved: Map<string, Reply>): Promise<Reply[]> {
  const out: Reply[] = new Array(rows.length);
  let next = 0, left = arg.ask ? Number(arg.ask) : Infinity;
  await Promise.all(Array.from({ length: size }, async () => { for (let i = next++; i < rows.length; i = next++) out[i] = saved.get(rows[i].id) ?? (left-- > 0 ? await ask(rows[i]) : { id: rows[i].id, output: null, ms: 0, error: NOT_ASKED }); }));
  return out;
}

async function main() {
  const test = sample(load("test"), arg.test), harmless = sample(load("harmless"), arg.harmless), rows = [...test, ...harmless];
  // The app hands the rules its vendor list, so they get the same here. A new vendor is never on it. Models get no list.
  const known = [...new Set(load("test").filter((r) => r.answer.kind !== "new_vendor").flatMap((r) => r.answer.vendorName ?? []))];
  const full = arg.test === "all" && arg.harmless === "all";
  const name = arg.name ?? `${arg.rules ? "rules" : arg.model}${full ? "" : ` (sample of ${rows.length})`}`;
  const raw = path.join(arg.out ? path.resolve("training/data") : path.join(OUT, "raw"), `reader-${name.replace(/[^\w.-]+/g, "-").replace(/-$/, "")}.jsonl`);
  const answers = (file: string) => readFileSync(file, "utf8").trim().split("\n").map((l) => JSON.parse(l) as Reply);
  const saved = arg["retry-failed"] ? answers(raw).filter((r) => r.output) : arg.ask && existsSync(raw) ? answers(raw).filter((r) => r.error !== NOT_ASKED) : [];
  const from = arg.from ? new Map(answers(arg.from).map((r) => [r.id, r])) : null;
  const replies = arg.rules
    ? rows.map((r): Reply => { const t = performance.now(); return { id: r.id, output: readByRules(r.message, known), ms: performance.now() - t }; })
    : from ? rows.map((r) => from.get(r.id) ?? { id: r.id, output: null, ms: 0, error: "no saved answer" })
    : await pool(rows, Number(arg.concurrency), new Map(saved.map((r) => [r.id, r])));
  const waiting = replies.filter((r) => r.error === NOT_ASKED).length;
  if (waiting) { writeFileSync(raw, replies.map((r) => JSON.stringify(r)).join("\n") + "\n"); console.log(`${waiting} emails left. Run the same command again.`); return; }
  // Scored after the quote check, because that is what the app acts on.
  const checked = replies.map((r, i) => ({ ...r, output: r.output && checkQuotes(r.output as ReaderOutput, readerUserText(rows[i].message)) }));
  const result = score(rows, checked);

  const entry: Scored & Record<string, unknown> = {
    name, ...result, testRows: test.length, harmlessRows: harmless.length, sampleSeed: full ? null : Number(arg.seed),
    ranAt: new Date().toISOString(), command: `npx tsx bench/reader-eval.ts ${process.argv.slice(2).join(" ")}`.trim(),
  };
  mkdirSync(path.join(OUT, "raw"), { recursive: true });
  const file = arg.out ? path.resolve(arg.out) : path.join(OUT, "reader.json");
  const all: Record<string, unknown> = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : {};
  writeFileSync(file, `${JSON.stringify({ ...all, [name]: entry }, null, 2)}\n`);
  if (!from) writeFileSync(raw, replies.map((r) => JSON.stringify({ ...r, ms: Math.round(r.ms * 100) / 100 })).join("\n") + "\n");
  console.log(JSON.stringify(entry, null, 2));
}
main().catch((e) => { console.error(e); process.exit(1); });
