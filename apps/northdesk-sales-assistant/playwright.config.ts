import { resolve } from "node:path";
import { defineConfig } from "@playwright/test";
import { API, AUTH_URL, PANEL, STAFF } from "./e2e/setup.ts";

const DATABASE_URL = "postgres://agent_hub:test@127.0.0.1:3047/agent_hub";
export default defineConfig({
  testDir: "e2e",
  globalSetup: "./e2e/setup.ts",
  timeout: 30_000,
  // The tests share one warehouse, and each accepts, rejects and counts in it.
  workers: 1,
  forbidOnly: !!process.env.CI,
  expect: { timeout: 8_000 },
  reporter: "line",
  use: { locale: "pl-PL", storageState: STAFF, screenshot: "only-on-failure", trace: "retain-on-failure", baseURL: PANEL, actionTimeout: 5_000, viewport: { width: 1440, height: 900 } },
  webServer: [{
    command: "rm -rf test-results/postgres && bun ../../packages/database/src/serve.ts",
    port: 3047,
    env: { DATABASE_URL, DATABASE_DIR: resolve("test-results/postgres") },
    gracefulShutdown: { signal: "SIGTERM", timeout: 8000 },
    reuseExistingServer: false,
  }, {
    command: "bun --no-env-file api/src/testing/server.ts",
    url: `${API}/api/me`,
    env: { DATABASE_URL, AUTH_URL, PORT: new URL(API).port, ALLOWED_ORIGINS: PANEL },
    gracefulShutdown: { signal: "SIGTERM", timeout: 8000 },
    reuseExistingServer: false,
  }, {
    command: `bunx vite preview --host 127.0.0.1 --port ${new URL(PANEL).port} --strictPort`,
    cwd: "web",
    url: PANEL,
    env: { NORTHDESK_URL: API },
    reuseExistingServer: false,
  }],
});
