import { mkdirSync, writeFileSync } from "node:fs";
import { startTestAuth } from "auth-client/testing";

export const AUTH_PORT = 3034;
export const WORKERS = 2;
/** A person has one piece of work at a time, so tests that run together need different people. */
export const stateOf = (worker: number) => `test-results/user-${worker}.json`;

/** Signs the users in at a test login service, which runs as long as the tests. */
export default async function setup() {
  const login = await startTestAuth({ port: AUTH_PORT });
  mkdirSync("test-results", { recursive: true });
  for (let worker = 0; worker < WORKERS; worker++) {
    const [name, value] = login.signIn({ role: "user", id: `ola-${worker}`, name: "Ola" }).cookie.split("=") as [string, string];
    writeFileSync(stateOf(worker), JSON.stringify({ cookies: [{ name, value, domain: "127.0.0.1", path: "/", expires: -1, httpOnly: true, secure: false, sameSite: "Lax" }], origins: [] }));
  }
  return login.stop;
}
