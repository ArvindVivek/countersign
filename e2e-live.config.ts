import { defineConfig } from "@playwright/test";
export default defineConfig({ testDir: "e2e-live", timeout: 900_000, expect: { timeout: 100_000 }, workers: 1, reporter: "list", use: { baseURL: process.env.LIVE_URL ?? "http://localhost:3210", viewport: { width: 1440, height: 900 } } });
