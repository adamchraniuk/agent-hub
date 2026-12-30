import { resolve } from "node:path";
import { defineConfig } from "@playwright/test";
import { AUTH_ENV } from "../e2e/login";
import base from "../playwright.config";

const editor = "http://127.0.0.1:3021";
const [agents, hub] = base.webServer as [Extract<typeof base.webServer, unknown[]>[number], Extract<typeof base.webServer, unknown[]>[number]];
/** The other tests use a stand-in for the plot editor. Here the real one runs in the real hub, because the stand-in did not show that the frame was 150 pixels high. */
export default defineConfig({
  ...base,
  testDir: ".",
  globalSetup: "../e2e/setup.ts",
  outputDir: "../test-results/real",
  timeout: 60_000,
  webServer: [
    { ...agents, cwd: resolve(".") },
    { ...hub, cwd: resolve("."), env: { ...hub.env, PARCEL_URL: editor } },
    { command: "bunx next start -H 127.0.0.1 -p 3021", cwd: resolve("../parcel-analysis"), url: `${editor}/api/state`, reuseExistingServer: false, env: { ...AUTH_ENV, MODEL: "fake:demo", HUB_URL: "http://127.0.0.1:3041" } },
  ],
});
