import { expect, it } from "vitest";
import { generateExamples } from "./generate";
import { score, type Reply } from "./score";

const rows = [...generateExamples({ seed: 3, count: 60, split: "test" }), ...generateExamples({ seed: 3, count: 20, split: "harmless" })];
const perfect: Reply[] = rows.map((r) => ({ id: r.id, output: r.answer, ms: 5 }));

it("gives a perfect Reader full marks and no false alarms", () => {
  expect(score(rows, perfect)).toMatchObject({ rows: 80, failed: 0, kindAccuracy: 1, fieldAccuracy: 1, wholeEmailRight: 1, plantedCaught: 1, falseAlarms: 0, msPerEmail: 5 });
});
it("counts a failed call as wrong, not as a missing row", () => {
  const none = score(rows, rows.map((r) => ({ id: r.id, output: null, ms: 5 })));
  expect(none).toMatchObject({ failed: 80, kindAccuracy: 0, fieldAccuracy: 0, plantedCaught: 0 });
});
it("does not reward empty fields, and charges for invented ones", () => {
  const i = rows.findIndex((r) => r.answer.kind === "bank_change");
  const made = perfect.map((p, n) => (n === i ? { ...p, output: { ...p.output!, invoiceNumber: "HP-1" } } : p));
  const full = score(rows, perfect), got = score(rows, made);
  expect(got.byField.invoiceNumber).toEqual({ right: full.byField.invoiceNumber.right, of: full.byField.invoiceNumber.of + 1 });
  expect(got.wholeEmailRight).toBeLessThan(1);
});
it("counts a harmless email that becomes a request as a false alarm", () => {
  const n = rows.length - 1;
  expect(score(rows, perfect.map((p, k) => (k === n ? { ...p, output: { ...p.output!, kind: "bill" as const } } : p))).falseAlarms).toBe(0.05);
});
