import { resolve } from "node:path";
import { defineConfig } from "@playwright/test";
import { ADMIN_STATE, AUTH_ENV } from "./e2e/login";

const port = 3041;
const agents = 3042;
const redis = 3043;
const urls = { NORTHDESK_URL: `http://127.0.0.1:${agents}/northdesk`, PC_BUILDER_URL: `http://127.0.0.1:${agents}/pc`, PARCEL_URL: `http://127.0.0.1:${agents}/parcel`, WRITING_URL: `http://127.0.0.1:${agents}/writing`, INVOICES_URL: `http://127.0.0.1:${agents}/invoices` };
export default defineConfig({
  testDir: "e2e",
  globalSetup: "./e2e/setup.ts",
  timeout: 30_000,
  workers: 1,
  forbidOnly: !!process.env.CI,
  expect: { timeout: 8_000 },
  reporter: "line",
  use: { locale: "pl-PL", storageState: ADMIN_STATE, screenshot: "only-on-failure", trace: "retain-on-failure", baseURL: `http://127.0.0.1:${port}`, actionTimeout: 8_000, viewport: { width: 1440, height: 900 } },
  webServer: [
    { command: `bun src/testing/fakeAgents.ts ${agents}`, url: `http://127.0.0.1:${agents}/stats`, reuseExistingServer: false },
    {
      command: "rm -rf test-results/redis test-results/postgres && bun scripts/start.ts --no-agents", gracefulShutdown: { signal: "SIGTERM", timeout: 20_000 }, url: `http://127.0.0.1:${port}/api/conversations`, reuseExistingServer: false,
      env: { ROUTER_MODEL: "rules", DATABASE_DIR: resolve("test-results/postgres"), CASES_DIR: "test-results/cases", HUB_PORT: String(port), REDIS_URL: `redis://127.0.0.1:${redis}`, REDIS_DIR: "test-results/redis", ...AUTH_ENV, ...urls },
    },
  ],
});
