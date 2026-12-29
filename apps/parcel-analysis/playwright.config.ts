import { resolve } from "node:path";
import { defineConfig } from "@playwright/test";
import { AUTH_PORT, HOST, STATE } from "./e2e/setup";

const port = 3021;
const DATABASE_URL = "postgres://agent_hub:test@127.0.0.1:3029/agent_hub";
export default defineConfig({
  testDir: "e2e",
  globalSetup: "./e2e/setup.ts",
  timeout: 30_000,
  workers: 4,
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  expect: { timeout: 15_000 },
  reporter: "line",
  use: { locale: "pl-PL", storageState: STATE, screenshot: "only-on-failure", trace: "retain-on-failure", baseURL: `http://127.0.0.1:${port}`, actionTimeout: 5_000, viewport: { width: 1440, height: 900 } },
  webServer: [{
    command: "rm -rf test-results/postgres && bun ../../packages/database/src/serve.ts",
    port: 3029,
    env: { DATABASE_URL, DATABASE_DIR: resolve("test-results/postgres") },
    gracefulShutdown: { signal: "SIGTERM", timeout: 8000 },
    reuseExistingServer: false,
  }, {
    command: `bunx next start -H 127.0.0.1 -p ${port}`,
    url: `http://127.0.0.1:${port}/api/state`,
    env: { AUTH_URL: `http://127.0.0.1:${AUTH_PORT}`, MODEL: "fake:demo", IMAGE_MODEL: "fake:demo", DATABASE_URL, HUB_URL: HOST },
    reuseExistingServer: false,
  }],
});
