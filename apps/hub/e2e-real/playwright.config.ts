import { resolve } from "node:path";
import { defineConfig } from "@playwright/test";
import { AUTH_ENV } from "../e2e/login";
import base from "../playwright.config";
import { INVOICES_SCREEN, NORTHDESK_PANEL } from "./addresses";

const editor = `http://127.0.0.1:${process.env.PLOTS_TEST_PORT || 3021}`;
const builder = "http://127.0.0.1:3031";
const northdesk = { NORTHDESK_URL: "http://127.0.0.1:3048", ALLOWED_ORIGINS: NORTHDESK_PANEL };
const writing = "http://127.0.0.1:3038";
const invoices = { NORTHDESK_URL: northdesk.NORTHDESK_URL, INVOICES_URL: INVOICES_SCREEN, INVOICES_API_URL: "http://127.0.0.1:3047", HUB_URL: "http://127.0.0.1:3041", INVOICES_KEY: "0".repeat(64), ...AUTH_ENV };
const [agents, hub] = base.webServer as [Extract<typeof base.webServer, unknown[]>[number], Extract<typeof base.webServer, unknown[]>[number]];
/** The other tests use stand-ins for the plot editor, the PC builder, the screen of invoices, Northdesk and the writing agent. Here the real ones run in the real hub, because the stand-in did not show that the frame was 150 pixels high. */
export default defineConfig({
  ...base,
  testDir: ".",
  globalSetup: "../e2e/setup.ts",
  globalTeardown: "../../parcel-analysis/e2e/outside.ts",
  outputDir: "../test-results/real",
  timeout: 60_000,
  webServer: [
    { ...agents, cwd: resolve(".") },
    { ...hub, cwd: resolve("."), env: { ...hub.env, PARCEL_URL: editor, PC_BUILDER_URL: builder, INVOICES_URL: invoices.INVOICES_URL, NORTHDESK_URL: northdesk.NORTHDESK_URL, WRITING_URL: writing } },
    { command: "bun --no-env-file server/src/testing/server.ts", cwd: resolve("../writing-assistant"), port: 3038, reuseExistingServer: false, env: { ...AUTH_ENV, PORT: "3038" } },
    { command: `rm -f test-results/outside.txt && bunx next start -H 127.0.0.1 -p ${new URL(editor).port}`, cwd: resolve("../parcel-analysis"), url: `${editor}/api/state`, reuseExistingServer: false, env: { ...AUTH_ENV, NODE_OPTIONS: `--import ${resolve("../parcel-analysis/src/testing/offline.mjs")}`, MODEL: "fake:demo", HUB_URL: "http://127.0.0.1:3041" } },
    { command: `bunx next start -H 127.0.0.1 -p ${new URL(builder).port}`, cwd: resolve("../pc-builder"), port: 3031, reuseExistingServer: false, env: { ...AUTH_ENV, MODEL: "fake:demo" } },
    { command: "bun --no-env-file src/testing/server.ts", cwd: resolve("../invoice-assistant/api"), port: 3047, reuseExistingServer: false, env: invoices },
    { command: "bunx next start -H 127.0.0.1 -p 3046", cwd: resolve("../invoice-assistant/web"), port: 3046, reuseExistingServer: false, env: invoices },
    { command: "bun --no-env-file api/src/testing/server.ts", cwd: resolve("../northdesk-sales-assistant"), url: `${northdesk.NORTHDESK_URL}/api/me`, gracefulShutdown: { signal: "SIGTERM", timeout: 8000 }, reuseExistingServer: false, env: { ...AUTH_ENV, ...northdesk, ACCEPT_SKILLS: "1", PORT: "3048" } },
    { command: `bunx vite preview --host 127.0.0.1 --port ${new URL(NORTHDESK_PANEL).port} --strictPort`, cwd: resolve("../northdesk-sales-assistant/web"), url: NORTHDESK_PANEL, reuseExistingServer: false, env: northdesk },
  ],
});
