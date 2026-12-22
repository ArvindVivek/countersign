/** Checks rows grown by Adaption with the same rules as our own answer key, and keeps the good ones.
 *  Run: npx tsx training/check-rows.ts <in.jsonl> [out.jsonl] */
import { readFileSync, writeFileSync } from "node:fs";
import type { ReaderOutput } from "@/core/types";
import { problemsIn } from "@/company/validate";
import { READER_SYSTEM } from "@/server/agents/reader-prompt";

const [input, output] = process.argv.slice(2);
if (!input) { console.error("Give the file to check."); process.exit(1); }
/** Adaption's export names its columns this way. Rows it grew carry only the enhanced pair. */
interface Row { prompt?: string; original_prompt?: string | null; original_completion?: string | null; enhanced_prompt?: string | null; enhanced_completion?: string | null }
const why: Record<string, number> = {}, good: string[] = [];
let ours = 0, bad = 0;
const known = new Set(readFileSync("training/data/train.pairs.jsonl", "utf8").trim().split("\n").map((l) => (JSON.parse(l) as Row).prompt));
for (const line of readFileSync(input, "utf8").trim().split("\n")) {
  const row = JSON.parse(line) as Row, prompt = row.enhanced_prompt ?? row.original_prompt ?? "", completion = row.enhanced_completion ?? row.original_completion ?? "";
  if (known.has(prompt)) { ours++; continue; }
  let found: string[];
  try { found = problemsIn(prompt.replace(READER_SYSTEM, ""), JSON.parse(completion) as ReaderOutput); } catch { found = ["is not JSON"]; }
  if (!prompt.includes("<message>")) found.push("no message in the prompt");
  if (!found.length) { good.push(line); continue; }
  bad++;
  for (const f of new Set(found)) why[f] = (why[f] ?? 0) + 1;
}
console.log(`our own rows skipped: ${ours}, new rows good: ${good.length}, new rows rejected: ${bad}`);
console.log(why);
if (output && good.length) writeFileSync(output, good.join("\n") + "\n");
