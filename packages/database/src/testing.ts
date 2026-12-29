import { randomBytes } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import pg from "pg";
import { startServer } from "./server";

export const freePort = () => new Promise<number>((done, fail) => {
  const probe = createServer().once("error", fail).listen(0, "127.0.0.1", () => {
    const { port } = probe.address() as { port: number };
    probe.close(() => done(port));
  });
});

const shared = globalThis as typeof globalThis & { testPostgres?: ReturnType<typeof start> };

async function start() {
  const folder = mkdtempSync(join(tmpdir(), "agent-hub-postgres-"));
  const server = await startServer({ folder: join(folder, "data"), port: await freePort(), password: randomBytes(8).toString("hex"), fast: true });
  return { ...server, async stop() { await server.stop(); rmSync(folder, { recursive: true, force: true }); } };
}

/** An empty database of its own for a test. All tests of one process share one Postgres. */
export async function testDatabase(): Promise<string> {
  const { url } = await (shared.testPostgres ??= start());
  const name = `test_${randomBytes(8).toString("hex")}`;
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  await client.query(`CREATE DATABASE ${name}`);
  await client.end();
  return Object.assign(new URL(url), { pathname: `/${name}` }).href;
}

/** Call it in `afterAll` of a preload, once for the whole run. */
export async function stopTestDatabases(): Promise<void> {
  const running = shared.testPostgres;
  shared.testPostgres = undefined;
  await (await running)?.stop();
}
