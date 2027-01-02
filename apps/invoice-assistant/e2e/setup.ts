import { mkdirSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { startTestAuth } from "auth-client/testing";

export const AUTH_PORT = 3064;
/** Stands for the hub: HUB_URL of the tested app. */
export const HOST = "http://127.0.0.1:3062";
export const NORTHDESK = "http://127.0.0.1:3066";
/** Tests run at the same time, so one that changes the data needs a person of its own. */
export const [STATE, RESTORING, ENGLISH, GUEST, IMPORTING, IMPORTING_GUEST, DECIDING, DECIDING_GUEST, ADMIN, READING, READING_GUEST, ASKING, REPORTING, REPORTING_GUEST, WRITING, WRITING_FRAMED, UNDATED, SEARCHING, JOINING, JOINING_GUEST, UNDOING, GOING, GOING_GUEST, TYPING, TYPING_FRAMED, COMPARING, LETTERS, LETTERS_FRAMED, SHEETS, TRYING, STAMPING, BARS, DELETING] = ["ola", "roman", "eva", "guest", "iza", "guest-2", "dorota", "guest-3", "ada", "rita", "guest-4", "zosia", "renata", "guest-5", "wiola", "wera", "urszula", "sylwia", "joanna", "guest-6", "ula", "piotr", "guest-7", "tomek", "tola", "cyryl", "lena", "lucja", "sonia", "teresa", "stefan", "basia", "daria"].map((name) => `test-results/${name}.json`) as [string, string, string, string, string, string, string, string, string, string, string, string, string, string, string, string, string, string, string, string, string, string, string, string, string, string, string, string, string, string, string, string, string];

/** The address of a page of the hub with the screen in a frame. */
export const framing = (screen: string, width = 1000) => `${HOST}/?screen=${encodeURIComponent(screen)}&width=${width}`;

/** Signs people in at a test login service, which runs as long as the tests. */
export default async function setup() {
  const hub = createServer((request, answer) => {
    const asked = new URL(request.url!, HOST).searchParams;
    const [screen, width] = [asked.get("screen") ?? "", Number(asked.get("width"))];
    answer.setHeader("Content-Type", "text/html").end(`<iframe style="width:${width}px;height:800px;border:0"></iframe><script>document.querySelector("iframe").src = ${JSON.stringify(screen)};</script>`);
  });
  await new Promise<void>((done) => hub.listen(Number(new URL(HOST).port), "127.0.0.1", done));
  const login = await startTestAuth({ port: AUTH_PORT });
  mkdirSync("test-results", { recursive: true });
  for (const [file, id, role] of [[STATE, "ola", "user"], [RESTORING, "roman", "user"], [ENGLISH, "eva", "user"], [GUEST, "guest", "guest"], [IMPORTING, "iza", "user"], [IMPORTING_GUEST, "guest-2", "guest"], [DECIDING, "dorota", "user"], [DECIDING_GUEST, "guest-3", "guest"], [ADMIN, "ada", "admin"], [READING, "rita", "user"], [READING_GUEST, "guest-4", "guest"], [ASKING, "zosia", "user"], [REPORTING, "renata", "user"], [REPORTING_GUEST, "guest-5", "guest"], [WRITING, "wiola", "user"], [WRITING_FRAMED, "wera", "user"], [UNDATED, "urszula", "user"], [SEARCHING, "sylwia", "user"], [JOINING, "joanna", "user"], [JOINING_GUEST, "guest-6", "guest"], [UNDOING, "ula", "user"], [GOING, "piotr", "user"], [GOING_GUEST, "guest-7", "guest"], [TYPING, "tomek", "user"], [TYPING_FRAMED, "tola", "user"], [COMPARING, "cyryl", "user"], [LETTERS, "lena", "user"], [LETTERS_FRAMED, "lucja", "user"], [SHEETS, "sonia", "user"], [TRYING, "teresa", "user"], [STAMPING, "stefan", "user"], [BARS, "basia", "user"], [DELETING, "daria", "user"]] as const) {
    const [name, value] = login.signIn({ role, id }).cookie.split("=") as [string, string];
    writeFileSync(file, JSON.stringify({ cookies: [{ name, value, domain: "127.0.0.1", path: "/", expires: -1, httpOnly: true, secure: false, sameSite: "Lax" }], origins: [] }));
  }
  return async () => {
    hub.close();
    hub.closeAllConnections();
    await login.stop();
  };
}
