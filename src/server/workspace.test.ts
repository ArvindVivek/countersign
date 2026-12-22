import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("next/headers", () => ({ cookies: async () => { throw new Error("not in a request"); } }));
import { sign, unsign } from "./workspace";

describe("signed cookies", () => {
  beforeEach(() => { vi.unstubAllEnvs(); });
  it("round-trips, and rejects edits, other cookie names and junk", () => {
    const s = sign("a", "ws_1");
    expect(unsign("a", s)).toBe("ws_1");
    expect(unsign("b", s)).toBeNull();
    expect(unsign("a", s.replace("ws_1", "ws_2"))).toBeNull();
    for (const bad of [undefined, "", ".", "ws_1", "ws_1.", ".x"]) expect(unsign("a", bad)).toBeNull();
  });
  it("refuses to run in production without a secret", () => {
    vi.stubEnv("APP_SECRET", ""); vi.stubEnv("NODE_ENV", "production");
    expect(() => sign("a", "x")).toThrow("APP_SECRET");
  });
});
