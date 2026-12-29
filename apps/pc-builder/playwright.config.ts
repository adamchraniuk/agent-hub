import { defineConfig } from "@playwright/test";
import { AUTH_PORT, STATE } from "./e2e/setup";

const port = 3031;
export default defineConfig({
  testDir: "e2e",
  globalSetup: "./e2e/setup.ts",
  timeout: 30_000,
  workers: 2,
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  expect: { timeout: 5_000 },
  reporter: "line",
  use: { locale: "pl-PL", storageState: STATE, screenshot: "only-on-failure", trace: "retain-on-failure", baseURL: `http://127.0.0.1:${port}`, actionTimeout: 5_000, viewport: { width: 1280, height: 900 } },
  webServer: {
    command: `bunx next start -H 127.0.0.1 -p ${port}`,
    url: `http://127.0.0.1:${port}/api/state`,
    env: { AUTH_URL: `http://127.0.0.1:${AUTH_PORT}`, MODEL: "fake:demo" },
    reuseExistingServer: false,
  },
});
