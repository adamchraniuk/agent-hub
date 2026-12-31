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

const shared = globalThis as typeof globalThis & { testPostgres?: ReturnType<typeof startTestPostgres> };

const PORTS_TRIED = 5;

/** Tests of several apps run at once, so another one may take the port before Postgres does. */
export async function startTestPostgres(pick = freePort) {
  const folder = mkdtempSync(join(tmpdir(), "agent-hub-postgres-"));
  const password = randomBytes(8).toString("hex");
  const attempt = async (left: number): Promise<Awaited<ReturnType<typeof startServer>>> => {
    try {
      return await startServer({ folder: join(folder, "data"), port: await pick(), password, fast: true });
    } catch (error) {
      if (left > 1 && /could not create any TCP\/IP sockets|could not bind/.test(String(error))) return attempt(left - 1);
      rmSync(folder, { recursive: true, force: true });
      throw error;
    }
  };
  const server = await attempt(PORTS_TRIED);
  return { ...server, async stop() { await server.stop(); rmSync(folder, { recursive: true, force: true }); } };
}

/** An empty database of its own for a test. All tests of one process share one Postgres. */
export async function testDatabase(): Promise<string> {
  const { url } = await (shared.testPostgres ??= startTestPostgres());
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
