import { mkdirSync, writeFileSync } from "node:fs";
import { startTestAuth } from "auth-client/testing";

export const PANEL = "http://127.0.0.1:3049";
export const API = "http://127.0.0.1:3048";
export const AUTH_URL = "http://127.0.0.1:3046";
export const STAFF = "test-results/staff.json";
export const CUSTOMER = "test-results/customer.json";

/** Signs people in at a test login service, which runs as long as the tests. */
export default async function setup() {
  const login = await startTestAuth({ port: Number(new URL(AUTH_URL).port) });
  mkdirSync("test-results", { recursive: true });
  for (const [file, id, role] of [[STAFF, "ada", "admin"], [CUSTOMER, "ola", "user"]] as const) {
    const [name, value] = login.signIn({ role, id }).cookie.split("=") as [string, string];
    writeFileSync(file, JSON.stringify({ cookies: [{ name, value, domain: "127.0.0.1", path: "/", expires: -1, httpOnly: true, secure: false, sameSite: "Lax" }], origins: [] }));
  }
  return () => login.stop();
}
