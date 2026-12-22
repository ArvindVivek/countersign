import { describe, expect, it } from "vitest";
import { weekly } from "./dashboard";

describe("paid by week", () => {
  const now = "2026-09-18T14:00:00.000Z", paid = (sentAt: string | null, amountCents: number) => ({ sentAt, amountCents });
  it("puts each payment in one week, and leaves out what is older or not sent", () => {
    const w = weekly([paid("2026-09-18T14:00:00.000Z", 100), paid("2026-09-11T14:00:00.000Z", 20), paid("2026-09-12T00:00:00.000Z", 3), paid("2026-01-01T00:00:00.000Z", 999), paid(null, 999)], now);
    expect(w).toHaveLength(8);
    expect(w.at(-1)!.cents).toBe(103);
    expect(w.at(-2)!.cents).toBe(20);
    expect(w.reduce((n, x) => n + x.cents, 0)).toBe(123);
  });
});
