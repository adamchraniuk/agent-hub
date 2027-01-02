import { resolve } from "node:path";
import { defineConfig } from "@playwright/test";
import { AUTH_PORT, HOST, NORTHDESK, STATE } from "./e2e/setup.ts";

const SCREEN = "http://127.0.0.1:3061";
const API = "http://127.0.0.1:3071";
const DATABASE_URL = "postgres://agent_hub:test@127.0.0.1:3069/agent_hub";
const env = { DATABASE_URL, AUTH_URL: `http://127.0.0.1:${AUTH_PORT}`, INVOICES_URL: SCREEN, INVOICES_API_URL: API, HUB_URL: HOST, NORTHDESK_URL: NORTHDESK, INVOICES_KEY: "0".repeat(64) };
export default defineConfig({
  testDir: "e2e",
  globalSetup: "./e2e/setup.ts",
  timeout: 30_000,
  workers: 4,
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  expect: { timeout: 15_000 },
  reporter: "line",
  use: { locale: "pl-PL", storageState: STATE, screenshot: "only-on-failure", trace: "retain-on-failure", baseURL: SCREEN, actionTimeout: 5_000, viewport: { width: 1440, height: 900 } },
  webServer: [{
    command: "rm -rf test-results/postgres && bun ../../packages/database/src/serve.ts",
    port: 3069,
    env: { DATABASE_URL, DATABASE_DIR: resolve("test-results/postgres") },
    gracefulShutdown: { signal: "SIGTERM", timeout: 8000 },
    reuseExistingServer: false,
  }, {
    command: "bun --no-env-file src/testing/server.ts",
    cwd: "api",
    port: 3071,
    // The tests look for Invoices of November and December 2026, and the demo data follows the date.
    env: { ...env, TEST_TODAY: "2026-12-31" },
    reuseExistingServer: false,
  }, {
    command: "bun --no-env-file api/src/testing/server.ts",
    cwd: "../northdesk-sales-assistant",
    url: `${NORTHDESK}/api/me`,
    env: { DATABASE_URL, AUTH_URL: env.AUTH_URL, PORT: new URL(NORTHDESK).port },
    gracefulShutdown: { signal: "SIGTERM", timeout: 8000 },
    reuseExistingServer: false,
  }, {
    command: "bunx next start -H 127.0.0.1 -p 3061",
    cwd: "web",
    port: 3061,
    env,
    reuseExistingServer: false,
  }],
});
