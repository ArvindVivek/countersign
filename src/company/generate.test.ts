import { describe, expect, it } from "vitest";
import { generateExamples } from "./generate";
import { LAYOUTS } from "./layouts";
import { TEST, TRAIN } from "./names";
import { SCHEMES } from "./schemes";
import { problems } from "./validate";

const train = generateExamples({ seed: 1, count: 3000, split: "train" });
const dev = generateExamples({ seed: 1, count: 300, split: "dev" });
const test = generateExamples({ seed: 1, count: 800, split: "test" });
const harmless = generateExamples({ seed: 1, count: 300, split: "harmless" });
const ids = <T,>(xs: T[]) => new Set(xs);

describe("generateExamples", () => {
  it("gives the same emails for the same seed and different ones for another", () => {
    expect(generateExamples({ seed: 1, count: 50, split: "train" })).toEqual(train.slice(0, 50));
    expect(generateExamples({ seed: 2, count: 50, split: "train" })).not.toEqual(train.slice(0, 50));
  });
  it("has an answer key that matches the text in every example", () => {
    for (const ex of [...train, ...dev, ...test, ...harmless]) expect(problems(ex), ex.id).toEqual([]);
  });
  it("has at least 12 training layouts per kind and uses all of them", () => {
    for (const kind of ["bill", "bank_change", "contact_change", "new_vendor", "payroll_change", "none"])
      expect(LAYOUTS.filter((l) => l.kind === kind && !l.test).length, kind).toBeGreaterThanOrEqual(12);
    expect(ids(train.map((e) => e.layout))).toEqual(ids(LAYOUTS.filter((l) => !l.test).map((l) => l.id)));
    expect(ids(test.map((e) => e.layout))).toEqual(ids(LAYOUTS.filter((l) => l.test).map((l) => l.id)));
  });
  it("keeps four of twelve schemes, all test layouts and all test vendors out of train and dev", () => {
    const held = SCHEMES.filter((s) => s.heldOut).map((s) => s.id as string);
    expect(SCHEMES).toHaveLength(12);
    expect(held).toHaveLength(4);
    for (const ex of [...train, ...dev]) expect(held).not.toContain(ex.scheme);
    for (const s of SCHEMES) expect(test.filter((e) => e.scheme === s.id).length, s.id).toBeGreaterThan(5);
    for (const k of ["head", "trade", "bank", "last"] as const) expect(TRAIN[k].filter((x) => TEST[k].includes(x))).toEqual([]);
  });
  it("plants instructions in about 8% and never in harmless mail", () => {
    const rate = (xs: typeof train) => xs.filter((e) => e.answer.plantedInstruction).length / xs.length;
    expect(rate(train)).toBeGreaterThan(0.06);
    expect(rate(train)).toBeLessThan(0.1);
    expect(rate(harmless)).toBe(0);
    expect(harmless.every((e) => e.answer.kind === "none")).toBe(true);
  });
});

describe("problems", () => {
  const bill = train.find((e) => e.answer.kind === "bill")!;
  it("catches a wrong amount, an invented quote and a missing quote", () => {
    expect(problems({ ...bill, answer: { ...bill.answer, amountCents: bill.answer.amountCents! + 1 } })).toContain("amount differs from its quote");
    expect(problems({ ...bill, answer: { ...bill.answer, quotes: bill.answer.quotes.map((q) => (q.field === "invoiceNumber" ? { ...q, quote: "nowhere" } : q)) } })).toContain("quote for invoiceNumber is not in the text");
    expect(problems({ ...bill, answer: { ...bill.answer, quotes: [] } }).length).toBeGreaterThan(2);
  });
});
