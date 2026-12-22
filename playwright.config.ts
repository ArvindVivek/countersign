import { defineConfig } from "@playwright/test";

/** Runs the production build on its own port with a throwaway database, saved model answers and the local copy of the rules. */
export default defineConfig({
  testDir: "e2e", timeout: 90_000, expect: { timeout: 20_000 }, workers: 1, fullyParallel: false, reporter: "list",
  use: { baseURL: "http://localhost:3333", viewport: { width: 1440, height: 900 }, trace: "retain-on-failure", contextOptions: { reducedMotion: "reduce" } },
  webServer: {
    command: "npm run start -- -p 3333", url: "http://localhost:3333/api/health", timeout: 60_000, reuseExistingServer: false,
    env: { GATEWAY: "local", LLM_MODE: "recorded", LOCAL_DB: "memory", DATABASE_URL: "", ALERT_TO: "", APP_SECRET: "e2e-only", APP_URL: "http://localhost:3333" },
  },
});
