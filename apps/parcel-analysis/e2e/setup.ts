import { mkdirSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { startTestAuth } from "auth-client/testing";

export const AUTH_PORT = 3024;
/** Stands for the hub: HUB_URL of the tested app. */
export const HOST = "http://127.0.0.1:3022";
export const DATABASE_URL = "postgres://agent_hub:test@127.0.0.1:3029/agent_hub";
export const STATE = "test-results/user.json";
/** Another person, so that the tests in English have their own projects. */
export const ENGLISH_STATE = "test-results/english-user.json";

/** A page with the editor in a frame, for one address of the editor. It keeps what it hears and answers as the hub does. */
export const framing = (editor: string) => `/?editor=${encodeURIComponent(editor)}`;
export const host = () => createServer((request, answer) => {
  const editor = new URL(request.url!, HOST).searchParams.get("editor") ?? "";
  answer.setHeader("Content-Type", "text/html").end(`<iframe style="width:1000px;height:800px"></iframe>
    <script>window.heard = []; const editor = ${JSON.stringify(editor)}; const frame = document.querySelector("iframe");
    window.tell = (busy, version) => frame.contentWindow.postMessage({ type: "host", busy, version }, new URL(editor).origin);
    addEventListener("message", (e) => { heard.push(e.data); if (e.data.type === "ready") tell(false, "1"); });
    frame.src = editor;</script>`);
});

export const GUEST_STATE = "test-results/guest.json";
export const ADMIN_STATES = ["test-results/admin-1.json", "test-results/admin-2.json"] as const;

/** Tests run at the same time, so each one that changes the same plot needs a person of its own. */
export const ownState = (n: 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14 | 15 | 16 | 17 | 18 | 19 | 20 | 21 | 22 | 23 | 24 | 25 | 26 | 27 | 28 | 29 | 30 | 31 | 32 | 33 | 34 | 35 | 36 | 37 | 38 | 39 | 40 | 41 | 42 | 43 | 44 | 45 | 46 | 47 | 48 | 49 | 50 | 51 | 52 | 53 | 54 | 55 | 56 | 57 | 58 | 59 | 60 | 61 | 62) => `test-results/person-${n}.json`;

/** Signs people in at a test login service, which runs as long as the tests. */
export default async function setup() {
  const hub = host();
  await new Promise<void>((done) => hub.listen(Number(new URL(HOST).port), "127.0.0.1", done));
  const login = await startTestAuth({ port: AUTH_PORT });
  mkdirSync("test-results", { recursive: true });
  for (const [file, id, person, role = "user"] of [[ADMIN_STATES[0], "admin-1", "Ewa", "admin"], [ADMIN_STATES[1], "admin-2", "Jan", "admin"], [GUEST_STATE, "guest-1", "Guest", "guest"], [STATE, "ola", "Ola"], [ENGLISH_STATE, "eva", "Eva"], ...([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 37, 38, 39, 40, 41, 42, 43, 44, 45, 46, 47, 48, 49, 50, 51, 52, 53, 54, 55, 56, 57, 58, 59, 60, 61, 62] as const).map((n) => [ownState(n), `person-${n}`, `Person ${n}`] as const)] as const) {
    const [name, value] = login.signIn({ role, id, name: person }).cookie.split("=") as [string, string];
    writeFileSync(file, JSON.stringify({ cookies: [{ name, value, domain: "127.0.0.1", path: "/", expires: -1, httpOnly: true, secure: false, sameSite: "Lax" }], origins: [] }));
  }
  return async () => {
    hub.close();
    hub.closeAllConnections();
    await login.stop();
  };
}
