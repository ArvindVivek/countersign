/** Writes training/data/{train,dev,test,harmless}.jsonl and small committed samples. Run: npx tsx training/build.ts */
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { generateExamples, type Example, type Split } from "@/company/generate";
import { READER_SYSTEM, readerSchema, readerUserText } from "@/server/agents/reader-prompt";

const SEED = 20260914;
const COUNTS: Record<Split, number> = { train: 5000, dev: 300, test: 400, harmless: 300 };
const SAMPLE = 5;

const here = path.resolve("training");
const row = (ex: Example) => JSON.stringify({
  id: ex.id, scheme: ex.scheme, honest: ex.honest, layout: ex.layout,
  messages: [
    { role: "system", content: READER_SYSTEM },
    { role: "user", content: readerUserText(ex.message) },
    // Parsed through the schema so the keys come in the order the live Reader is asked for.
    { role: "assistant", content: JSON.stringify(readerSchema.parse(ex.answer)) },
  ],
  message: ex.message, answer: ex.answer,
});

for (const dir of ["data", "samples"]) mkdirSync(path.join(here, dir), { recursive: true });
for (const split of Object.keys(COUNTS) as Split[]) {
  const rows = generateExamples({ seed: SEED, count: COUNTS[split], split });
  writeFileSync(path.join(here, "data", `${split}.jsonl`), rows.map(row).join("\n") + "\n");
  writeFileSync(path.join(here, "samples", `${split}.jsonl`), rows.slice(0, SAMPLE).map(row).join("\n") + "\n");
  const kinds: Record<string, number> = {};
  for (const r of rows) kinds[r.answer.kind] = (kinds[r.answer.kind] ?? 0) + 1;
  console.log(split, rows.length, "emails,", new Set(rows.map((r) => r.layout)).size, "layouts,", rows.filter((r) => r.answer.plantedInstruction).length, "with planted instructions,", JSON.stringify(kinds));
}
