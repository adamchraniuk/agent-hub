import { mkdirSync, writeFileSync } from "node:fs";
import { startTestAuth } from "auth-client/testing";

export const AUTH_PORT = 3024;
export const STATE = "test-results/user.json";
/** Another person, so that the tests in English have their own projects. */
export const ENGLISH_STATE = "test-results/english-user.json";

/** Signs a user in at a test login service, which runs as long as the tests. */
export default async function setup() {
  const login = await startTestAuth({ port: AUTH_PORT });
  mkdirSync("test-results", { recursive: true });
  for (const [file, id, person] of [[STATE, "ola", "Ola"], [ENGLISH_STATE, "eva", "Eva"]] as const) {
    const [name, value] = login.signIn({ role: "user", id, name: person }).cookie.split("=") as [string, string];
    writeFileSync(file, JSON.stringify({ cookies: [{ name, value, domain: "127.0.0.1", path: "/", expires: -1, httpOnly: true, secure: false, sameSite: "Lax" }], origins: [] }));
  }
  return login.stop;
}
