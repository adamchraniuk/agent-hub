/** Starts everything the hub needs with one command: the login service, Redis, the worker, the hub and the agents that are not running yet. */
import { type ChildProcess, spawn } from "node:child_process";
import { existsSync, mkdirSync } from "node:fs";
import { connect as dial } from "node:net";
import { resolve } from "node:path";
import { config } from "../src/lib/config";

const dev = process.argv.includes("--dev");
/** The agents were built, so they run as on a server and are started again after a crash. Without it they run in development mode. */
const built = process.argv.includes("--built");
const withAgents = !process.argv.includes("--no-agents");
const RESTART_MS = 1000;
const REDIS_WAIT = 50;
const hubPort = process.env.HUB_PORT ?? "3040";
const running = new Set<ChildProcess>();
let closing = false;

function run(name: string, command: string[], options: { cwd?: string; env?: Record<string, string>; onExit?: () => void } = {}): ChildProcess {
  const child = spawn(command[0]!, command.slice(1), { cwd: options.cwd, env: { ...process.env, ...options.env }, stdio: ["ignore", "pipe", "pipe"], detached: true });
  running.add(child);
  for (const stream of [child.stdout, child.stderr]) stream.setEncoding("utf8").on("data", (text: string) => { for (const line of text.split("\n")) if (line.trim()) console.log(`[${name}] ${line}`); });
  child.on("error", (error) => console.log(`[${name}] nie wystartował: ${error.message}`));
  child.on("exit", (code) => {
    running.delete(child);
    if (closing) return;
    console.log(`[${name}] zakończył pracę (${code ?? "sygnał"})`);
    options.onExit?.();
  });
  return child;
}

const answers = (address: string) => new Promise<boolean>((done) => {
  const { hostname, port } = new URL(address);
  const socket = dial({ host: hostname, port: Number(port) });
  const end = (up: boolean) => { socket.destroy(); done(up); };
  socket.setTimeout(1000, () => end(false)).on("connect", () => end(true)).on("error", () => end(false));
});

async function redis() {
  const address = config.redis();
  if (await answers(address)) return console.log(`[redis] już działa: ${new URL(address).host}`);
  const { hostname, port } = new URL(address);
  if (!["127.0.0.1", "localhost"].includes(hostname)) throw new Error(`Redis pod adresem ${hostname} nie odpowiada.`);
  console.log("[redis] uruchamiam (pierwszy raz może potrwać kilka minut, bo Redis jest budowany ze źródeł)");
  const { default: RedisBinary } = await import("redis-memory-server/lib/util/RedisBinary");
  const program = await RedisBinary.getPath();
  const folder = resolve(process.env.REDIS_DIR ?? ".local/redis");
  mkdirSync(folder, { recursive: true });
  run("redis", [program, "--port", port, "--bind", "127.0.0.1", "--dir", folder, "--appendonly", "yes", "--loglevel", "warning"], { onExit: () => void setTimeout(() => void redis(), RESTART_MS) });
  for (let i = 0; i < REDIS_WAIT; i++) {
    if (await answers(address)) return;
    await new Promise((done) => setTimeout(done, 100));
  }
  throw new Error("Redis nie wystartował.");
}

async function login() {
  const address = config.auth();
  if (await answers(address)) return console.log(`[logowanie] już działa: ${new URL(address).host}`);
  run("logowanie", ["bun", "src/main.ts"], { cwd: config.agentFile("auth"), env: { AUTH_URL: address }, onExit: () => void setTimeout(() => void login(), RESTART_MS) });
}

let work: ChildProcess | undefined;
function worker() {
  work = run("worker", ["bun", "src/worker.ts"], { onExit: () => void setTimeout(worker, RESTART_MS) });
}

const AGENTS = [["northdesk", "northdesk-sales-assistant", config.northdesk()], ["pc-builder", "pc-builder", config.pcBuilder()], ["działki", "parcel-analysis", config.parcel()], ["tekst", "writing-assistant", config.writing()]] as const;
async function agents() {
  for (const [name, folder, address] of AGENTS) {
    const cwd = config.agentFile(folder);
    const start = () => void run(name, ["bun", "run", built ? "start" : "dev"], { cwd, env: { ACCEPT_SKILLS: "1" }, ...(built && { onExit: () => void setTimeout(start, RESTART_MS) }) });
    if (await answers(address)) console.log(`[${name}] już działa: ${new URL(address).host}`);
    else if (existsSync(cwd)) start();
    else console.log(`[${name}] pomijam, nie ma folderu ${cwd}`);
  }
}

/** Only programs started here are closed. The worker goes first, so that it can still write down what it was doing. */
async function close(code = 0) {
  if (closing) return;
  closing = true;
  const all = [...running];
  const isRedis = (child: ChildProcess) => child.spawnfile.endsWith("redis-server");
  const stop = (children: ChildProcess[]) => Promise.all(children.map((child) => new Promise<void>((done) => {
    child.once("exit", () => done());
    try { process.kill(-child.pid!, "SIGTERM"); } catch { done(); }
    setTimeout(done, 6000).unref();
  })));
  await stop(all.filter((c) => c === work));
  await stop(all.filter((c) => c !== work && !isRedis(c)));
  await stop(all.filter(isRedis));
  process.exit(code);
}
for (const signal of ["SIGINT", "SIGTERM"] as const) process.on(signal, () => void close());

await login();
await redis();
worker();
run("hub", ["node_modules/.bin/next", dev ? "dev" : "start", "-H", "127.0.0.1", "-p", hubPort], { onExit: () => void close(1) });
if (withAgents) await agents();
console.log(`\nHub: http://127.0.0.1:${hubPort}\n`);
