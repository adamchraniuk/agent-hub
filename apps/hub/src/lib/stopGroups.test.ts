import { afterEach, expect, test } from "bun:test";
import { type ChildProcess, spawn } from "node:child_process";
import { stopGroups } from "./stopGroups";

const started: number[] = [];
afterEach(() => { for (const pid of started.splice(0)) try { process.kill(pid, "SIGKILL"); } catch {} });
const alive = (pid: number) => { try { return process.kill(pid, 0); } catch { return false; } };
const DEAF = `process.on("SIGTERM", () => {}); console.log(process.pid); setInterval(() => {}, 1000)`;
/** Starts a group and waits for the pid that its server writes. */
async function group(code: string): Promise<{ child: ChildProcess; server: number }> {
  const child = spawn(process.execPath, ["-e", code], { stdio: ["ignore", "pipe", "ignore"], detached: true });
  const server = Number(String(await new Promise((done) => child.stdout!.once("data", done))));
  started.push(child.pid!, server);
  return { child, server };
}
const gone = async (pid: number) => { for (let i = 0; i < 40 && alive(pid); i++) await Bun.sleep(25); return !alive(pid); };

test("a server that does not end is killed, also when its starter has ended at once", async () => {
  const alone = await group(DEAF);
  const left = await group(`const server = Bun.spawn([process.execPath, "-e", ${JSON.stringify(DEAF)}], { stdout: "inherit" }); setInterval(() => {}, 1000)`);
  expect(left.server).not.toBe(left.child.pid!);
  await stopGroups([alone.child, left.child], { force: true, waitMs: 300 });
  expect(await gone(alone.server)).toBe(true);
  expect(await gone(left.server)).toBe(true);
});

test("a store is asked to end but never killed", async () => {
  const { child, server } = await group(DEAF);
  await stopGroups([child], { force: false, waitMs: 200 });
  await Bun.sleep(100);
  expect(alive(server)).toBe(true);
});

test("a program that ends by itself is not waited for", async () => {
  const { child } = await group("console.log(process.pid); setInterval(() => {}, 1000)");
  const begun = Date.now();
  await stopGroups([child], { force: true, waitMs: 5000 });
  expect(Date.now() - begun).toBeLessThan(2000);
});
