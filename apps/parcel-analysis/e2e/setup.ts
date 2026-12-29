import { mkdirSync, writeFileSync } from "node:fs";
import { startTestAuth } from "auth-client/testing";

export const AUTH_PORT = 3024;
export const STATE = "test-results/user.json";

/** Signs a user in at a test login service, which runs as long as the tests. */
export default async function setup() {
  const login = await startTestAuth({ port: AUTH_PORT });
  const [name, value] = login.signIn({ role: "user", id: "ola", name: "Ola" }).cookie.split("=") as [string, string];
  mkdirSync("test-results", { recursive: true });
  writeFileSync(STATE, JSON.stringify({ cookies: [{ name, value, domain: "127.0.0.1", path: "/", expires: -1, httpOnly: true, secure: false, sameSite: "Lax" }], origins: [] }));
  return login.stop;
}
