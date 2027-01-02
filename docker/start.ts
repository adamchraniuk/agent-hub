import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
import { connect, createServer } from "node:net";
import { networkInterfaces } from "node:os";
import { PORTS } from "./ports";

/** The apps listen on 127.0.0.1 only. Docker brings the visitors to the container's own address, so they are passed on from there. */
function passOn(address: string, port: number) {
  createServer((visitor) => {
    const app = connect(port, "127.0.0.1");
    visitor.pipe(app).pipe(visitor);
    for (const [one, other] of [[visitor, app], [app, visitor]] as const) one.on("error", () => other.destroy()).on("close", () => other.destroy());
  }).listen(port, address);
}

function models(): Record<string, string> {
  const { MODEL, CLAUDE_CODE_OAUTH_TOKEN } = process.env;
  if (!MODEL) {
    console.log("Bez modelu: ustaw MODEL w pliku .env. Przygotowane odpowiedzi mają tylko pc-builder i działki.");
    return { MODEL: "fake:demo", ROUTER_MODEL: "rules", TRANSLATE_MODEL: "none" };
  }
  if (MODEL.startsWith("claude-code:") && !CLAUDE_CODE_OAUTH_TOKEN) console.log("Brakuje CLAUDE_CODE_OAUTH_TOKEN w pliku .env. Token utworzy polecenie: claude setup-token");
  return { ROUTER_MODEL: MODEL, HUB_MODEL: MODEL, CHAT_MODEL: MODEL, TRANSLATE_MODEL: MODEL };
}

// Compose passes a setting that is not in .env as an empty text.
for (const [name, value] of Object.entries(process.env)) if (value === "") delete process.env[name];
for (const app of ["auth", "hub", "northdesk-sales-assistant", "parcel-analysis", "invoice-assistant"]) mkdirSync(`/data/${app}`, { recursive: true, mode: 0o700 });
for (const { address, family, internal } of Object.values(networkInterfaces()).flatMap((all) => all ?? [])) if (!internal && family === "IPv4") for (const port of PORTS) passOn(address, port);

const hub = spawn("bun", ["scripts/start.ts", "--built"], { cwd: "apps/hub", env: { ...process.env, ...models() }, stdio: "inherit" });
for (const signal of ["SIGINT", "SIGTERM"] as const) process.on(signal, () => hub.kill(signal));
hub.on("exit", (code) => process.exit(code ?? 1));
