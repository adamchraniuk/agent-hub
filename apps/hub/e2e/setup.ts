import { spawnSync } from "node:child_process";
import { request } from "@playwright/test";
import { ADMIN, ADMIN_STATE, AUTH, AUTH_ENV, PASSWORD, USER } from "./login";

/** Makes an admin with the real command and an ordinary account with the admin's session. The tests run as the admin. */
export default async function setup() {
  const made = spawnSync("bun", ["src/admin.ts", ADMIN], { cwd: "../auth", input: `${PASSWORD}\n`, env: { ...process.env, ...AUTH_ENV }, encoding: "utf8" });
  if (made.status !== 0) throw new Error(made.stderr);
  const calls = spawnSync("bun", ["--no-env-file", "e2e/usage.ts"], { env: { ...process.env, ...AUTH_ENV }, encoding: "utf8" });
  if (calls.status !== 0 || calls.stderr) throw new Error(calls.stderr);
  const page = await request.newContext({ baseURL: AUTH, extraHTTPHeaders: { origin: AUTH } });
  const signedIn = await page.post("/api/auth/sign-in/email", { data: { email: ADMIN, password: PASSWORD } });
  if (!signedIn.ok()) throw new Error(`Sign-in: ${signedIn.status()}`);
  const added = await page.post("/api/auth/admin/create-user", { data: { email: USER, password: PASSWORD, name: "Ola", role: "user" } });
  if (!added.ok()) throw new Error(`Account: ${added.status()}`);
  await page.storageState({ path: ADMIN_STATE });
  await page.dispose();
}
