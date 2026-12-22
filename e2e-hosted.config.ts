import { defineConfig } from "@playwright/test";

/** The same app tests, run against the public site with live services. LIVE_URL names another address. */
export default defineConfig({
  testDir: "e2e", timeout: 240_000, expect: { timeout: 90_000 }, workers: 1, fullyParallel: false, reporter: "list",
  use: { baseURL: process.env.LIVE_URL ?? "https://countersign-hq.vercel.app", viewport: { width: 1440, height: 900 }, contextOptions: { reducedMotion: "reduce" } },
});
