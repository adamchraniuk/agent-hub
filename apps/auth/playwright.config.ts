import { defineConfig } from "@playwright/test";
import { AUTH, HUB } from "./e2e/people.ts";

export default defineConfig({
  testDir: "e2e",
  timeout: 30_000,
  // The tests share the accounts of one service.
  workers: 1,
  forbidOnly: !!process.env.CI,
  expect: { timeout: 8_000 },
  reporter: "line",
  use: { locale: "pl-PL", colorScheme: "light", screenshot: "only-on-failure", trace: "retain-on-failure", baseURL: AUTH, actionTimeout: 5_000, viewport: { width: 1440, height: 900 } },
  webServer: {
    command: "bun --no-env-file src/testing/server.ts",
    url: `${AUTH}/login`,
    env: { AUTH_URL: AUTH, HUB_URL: HUB },
    gracefulShutdown: { signal: "SIGTERM", timeout: 8000 },
    reuseExistingServer: false,
  },
});
