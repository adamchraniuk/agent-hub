import { type ChildProcess, spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Redis } from "ioredis";
import RedisBinary from "redis-memory-server/lib/util/RedisBinary";

const freePort = () => new Promise<number>((done) => {
  const server = createServer().listen(0, "127.0.0.1", () => {
    const { port } = server.address() as { port: number };
    server.close(() => done(port));
  });
});

/** A real, empty Redis of the test's own. */
export async function startRedis() {
  const [program, port] = await Promise.all([RedisBinary.getPath(), freePort()]);
  const folder = mkdtempSync(join(tmpdir(), "hub-redis-"));
  const child: ChildProcess = spawn(program, ["--port", String(port), "--bind", "127.0.0.1", "--dir", folder, "--save", ""], { stdio: "ignore" });
  const url = `redis://127.0.0.1:${port}`;
  const probe = new Redis(url, { retryStrategy: () => 50, maxRetriesPerRequest: null });
  probe.on("error", () => {});
  await probe.ping();
  probe.disconnect();
  return { url, stop: () => new Promise<void>((done) => { child.once("exit", () => { rmSync(folder, { recursive: true, force: true }); done(); }); child.kill(); }) };
}
