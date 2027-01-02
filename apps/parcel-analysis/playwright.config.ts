import { resolve } from "node:path";
import { defineConfig } from "@playwright/test";
import { AUTH_PORT, DATABASE_URL, HOST, STATE } from "./e2e/setup";

const port = 3021;
/** GitHub has no graphics card, so the processor draws the 3D garden there, several times slower. */
const slow = !!process.env.CI;
export default defineConfig({
  testDir: "e2e",
  globalSetup: "./e2e/setup.ts",
  globalTeardown: "./e2e/outside.ts",
  timeout: slow ? 120_000 : 30_000,
  workers: slow ? 2 : 4,
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  expect: { timeout: slow ? 45_000 : 15_000 },
  reporter: "line",
  use: { locale: "pl-PL", storageState: STATE, screenshot: "only-on-failure", trace: "retain-on-failure", baseURL: `http://127.0.0.1:${port}`, actionTimeout: slow ? 30_000 : 5_000, viewport: { width: 1440, height: 900 } },
  webServer: [{
    command: "rm -rf test-results/postgres && bun ../../packages/database/src/serve.ts",
    port: 3029,
    env: { DATABASE_URL, DATABASE_DIR: resolve("test-results/postgres") },
    gracefulShutdown: { signal: "SIGTERM", timeout: 8000 },
    reuseExistingServer: false,
  }, {
    command: `rm -f test-results/outside.txt && bunx next start -H 127.0.0.1 -p ${port}`,
    url: `http://127.0.0.1:${port}/api/state`,
    env: { NODE_OPTIONS: `--import ${resolve("src/testing/offline.mjs")}`, AUTH_URL: `http://127.0.0.1:${AUTH_PORT}`, MODEL: "fake:demo", IMAGE_MODEL: "fake:demo", DATABASE_URL, HUB_URL: HOST },
    reuseExistingServer: false,
  }],
});
