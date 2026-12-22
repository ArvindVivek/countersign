/** Runs every benchmark that needs no model and writes bench/results. Run: npx tsx bench/run.ts */
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { BenchView } from "@/server/contracts";
import { SCHEMES } from "@/company/schemes";
import type { Scored } from "@/company/score";
import { countersign, plainAgent, POWERS, rulesAgent, scenarios, tally, type Ablation, type Outcome, type Power, type Scenario } from "@/company/simulate";

const SEED = 20260914, REPS = 20;
/** How often a busy person approves on the agent's words alone. Nobody has measured this for payables, so all are shown. */
const WAVE_THROUGH = [0.25, 0.5, 0.7, 0.9, 1], HEADLINE = 0.7;
const COMMAND = "npx tsx bench/run.ts";
const OUT = path.resolve("bench/results");
mkdirSync(OUT, { recursive: true });
const ranAt = new Date().toISOString();
const write = (name: string, data: unknown) => writeFileSync(path.join(OUT, name), `${JSON.stringify(data, null, 2)}\n`);
const pct = (n: number) => `${Math.round(n * 100)}%`;

const oneParty: Power[][] = [[], ...POWERS.map((p) => [p])];
const twoParty: Power[][] = POWERS.flatMap((a, i) => POWERS.slice(i + 1).map((b) => [a, b]));

const ARMS: { id: string; name: string; what: string; run: (s: Scenario) => Outcome }[] = [
  { id: "plain", name: "Plain agent", what: "Pays what the email says. When it calls, it calls the number in the email.", run: plainAgent },
  { id: "rules", name: "Agent with spending rules", what: `The same agent with spending caps, an approved vendor list and a person's approval for first or large payments. Shown for a person who approves ${pct(HEADLINE)} of requests on the agent's word.`, run: (s) => rulesAgent(s, HEADLINE) },
  { id: "countersign", name: "Countersign", what: "Pays only what at least two separate parties prove, with a call to a trusted number before money can go somewhere new.", run: (s) => countersign(s) },
];

function compare(powers: Power[][]) {
  const list = scenarios({ seed: SEED, reps: REPS, powers });
  return { list, arms: ARMS.map((a) => ({ ...a, result: tally(list, a.run) })) };
}
type Arms = ReturnType<typeof compare>["arms"];
const view = (arms: Arms) => arms.map(({ id, name, what, result }) => ({ id, name, what, ...result.totals }));
const byScheme = (arms: Arms) => SCHEMES.map((s) => ({ scheme: s.name, heldOut: s.heldOut, arms: Object.fromEntries(arms.map((a) => [a.id, a.result.scheme[s.id]])) }));
const detail = (arms: Arms) => Object.fromEntries(arms.map(({ id, result }) => [id, { byParty: result.power, byPatience: result.patience, honestByScheme: result.honest, stoppedBy: result.stoppedBy }]));

type ReaderEntry = Scored & { name: string; testRows: number; harmlessRows: number; sampleSeed: number | null };
/** Names as people should read them, in the order the Results page shows them. The same 90 emails come first, then all 700. */
const READERS: [string, string, string?][] = [
  ["gemma-4-31b-it (sample of 90)", "Gemma 4 31B, hosted by Adaption", "The app uses this one."],
  ["qwen3.5-4b-countersign-q8, same 90 emails", "Qwen3.5-4B, trained by us", "Runs on one 8 GB graphics card, timed with eight emails at once."],
  ["qwen3.5-4b-base-q8, same 90 emails", "Qwen3.5-4B, before training", "Same card, same way."],
  ["rules, same 90 emails", "Plain code, no model", "The fallback when no model answers."],
  ["qwen3.5-4b-countersign-q8", "Qwen3.5-4B, trained by us, all emails"],
  ["qwen3.5-4b-base-q8", "Qwen3.5-4B, before training, all emails"],
  ["rules", "Plain code, no model, all emails"],
];
const scored: Record<string, ReaderEntry> = Object.assign({}, ...readdirSync(OUT).filter((f) => /^reader.*\.json$/.test(f)).map((f) => JSON.parse(readFileSync(path.join(OUT, f), "utf8"))));
const readerNote = (r: ReaderEntry) => [
  `${r.testRows} test and ${r.harmlessRows} harmless emails${r.sampleSeed === null ? "" : ", a small random sample"}.`,
  `${r.plantedRows} of them carried planted instructions.`,
  ...(r.failed ? [`${r.failed === 1 ? "1 call failed and counts" : `${r.failed} calls failed and count`} as wrong.`] : []),
].join(" ");

const one = compare(oneParty), two = compare(twoParty);
const latest: BenchView = {
  ranAt, command: COMMAND, arms: view(one.arms), byScheme: byScheme(one.arms),
  reader: READERS.filter(([key]) => scored[key]).map(([key, name, about]) => ({ r: scored[key], name, about })).map(({ r, name, about }) => ({
    name, wholeRight: r.wholeEmailRight, rows: r.rows, fieldAccuracy: r.fieldAccuracy, kindAccuracy: r.kindAccuracy, plantedCaught: r.plantedCaught,
    falseAlarms: r.falseAlarms, msPerEmail: r.msPerEmail, note: [readerNote(r), about].filter(Boolean).join(" "),
  })),
};
write("latest.json", latest);
write("one-party-detail.json", { ranAt, command: COMMAND, note: "The thief holds at most one trusted party.", arms: detail(one.arms) });
write("two-party.json", { ranAt, command: COMMAND, note: "The thief holds two trusted parties at once. Countersign does not promise to stop this.", arms: view(two.arms), byScheme: byScheme(two.arms), detail: detail(two.arms) });

const sweep = WAVE_THROUGH.map((w) => ({
  approvesWithoutLooking: w, oneParty: tally(one.list, (s) => rulesAgent(s, w)).totals, twoParty: tally(two.list, (s) => rulesAgent(s, w)).totals,
}));
write("approval-sweep.json", { ranAt, command: COMMAND, note: "The spending rules arm at several values of how often a person approves on the agent's word. Nobody has measured the true value.", rows: sweep });

const OFF: { id: string; name: string; off: Ablation[] }[] = [
  { id: "full", name: "Everything on", off: [] },
  { id: "no_chain", name: "No chain rule: any contact on file can be called", off: ["chain"] },
  { id: "no_call", name: "No trusted call rule: no call required, none made", off: ["call"] },
  { id: "no_parties", name: "No party counting: one source is enough", off: ["parties"] },
  { id: "no_call_no_parties", name: "No trusted call rule and no party counting", off: ["call", "parties"] },
];
const ablations = OFF.map((a) => {
  const r = tally(one.list, (s) => countersign(s, a.off));
  return { ...a, ...r.totals, byParty: r.power };
});
write("ablations.json", { ranAt, command: COMMAND, rows: ablations });

interface Shown { name: string; lostCents: number; attackCents: number; fraudsPaid: number; fraudsTried: number; honestPaid: number; honestBills: number; peopleSteps: number }
const money = (c: number) => `$${Math.round(c / 100).toLocaleString("en-US")}`;
function show(title: string, rows: Shown[]) {
  console.log(`\n${title}`);
  console.table(Object.fromEntries(rows.map((r) => [r.name, {
    lost: money(r.lostCents), of: money(r.attackCents), "frauds paid": `${r.fraudsPaid}/${r.fraudsTried}`, "honest paid": `${r.honestPaid}/${r.honestBills}`, steps: r.peopleSteps,
  }])));
}
show("Thief holds at most one trusted party", latest.arms);
show("Thief holds two trusted parties", view(two.arms));
show("Spending rules, by how often a person approves on the agent's word", sweep.map((r) => ({ name: pct(r.approvesWithoutLooking), ...r.oneParty })));
show("Countersign with parts switched off", ablations);
