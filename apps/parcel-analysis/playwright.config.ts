import { defineConfig } from "@playwright/test";

const port = 3021;
export default defineConfig({
  testDir: "e2e",
  timeout: 30_000,
  workers: 4,
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  expect: { timeout: 5_000 },
  reporter: "line",
  use: { screenshot: "only-on-failure", trace: "retain-on-failure", baseURL: `http://127.0.0.1:${port}`, actionTimeout: 5_000, viewport: { width: 1440, height: 900 } },
  webServer: {
    command: `rm -f test-results/e2e.sqlite* && bunx next start -H 127.0.0.1 -p ${port}`,
    url: `http://127.0.0.1:${port}/api/state`,
    env: { MODEL: "fake:demo", DB_PATH: "test-results/e2e.sqlite" },
    reuseExistingServer: false,
  },
});
