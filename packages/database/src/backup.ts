import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import pg from "pg";
import { startServer } from "./server";

/** What Postgres makes anew at its start, and what its documentation leaves out of a base backup. */
const LEFT_OUT = new Set(["postmaster.pid", "postmaster.opts", "pg_wal", "pg_replslot", "pg_dynshmem", "pg_notify", "pg_serial", "pg_snapshots", "pg_stat_tmp", "pg_subtrans", "pgsql_tmp"]);
const CONTROL = "pg_control";
const SEGMENT = /^[0-9A-F]{24}$|\.history$/;

/** The rows of each table, by "schema.table". */
export type Counts = Record<string, number>;

const isGone = (error: unknown) => (error as NodeJS.ErrnoException).code === "ENOENT";

/** A running program may remove a file while its folder is copied. */
function copyFile(from: string, to: string): void {
  try {
    copyFileSync(from, to);
  } catch (error) {
    if (!isGone(error)) throw error;
  }
}

export function copyFolder(from: string, to: string, skip: (name: string) => boolean = () => false): void {
  mkdirSync(to, { recursive: true, mode: 0o700 });
  for (const entry of readdirSync(from, { withFileTypes: true })) {
    const [source, target] = [join(from, entry.name), join(to, entry.name)];
    if (entry.isDirectory()) {
      if (skip(entry.name)) mkdirSync(target, { mode: 0o700 });
      else copyFolder(source, target, skip);
    } else if (entry.isFile() && !skip(entry.name)) copyFile(source, target);
  }
}

async function connected<T>(url: string, work: (client: pg.Client) => Promise<T>): Promise<T> {
  const client = new pg.Client({ connectionString: url, connectionTimeoutMillis: 5000 });
  client.on("error", () => {});
  await client.connect();
  try {
    return await work(client);
  } finally {
    await client.end().catch(() => {});
  }
}

export async function countRows(client: pg.Client): Promise<Counts> {
  const { rows } = await client.query<{ name: string; sql: string }>(
    `SELECT schemaname || '.' || tablename AS name, format('SELECT count(*)::int AS n FROM %I.%I', schemaname, tablename) AS sql
     FROM pg_tables WHERE schemaname NOT IN ('pg_catalog', 'information_schema') ORDER BY 1`,
  );
  const counts: Counts = {};
  for (const { name, sql } of rows) counts[name] = (await client.query<{ n: number }>(sql)).rows[0]!.n;
  return counts;
}

/** Copies the data of a running Postgres, which goes on working. Returns the rows at the end of the copy. */
export function copyDatabase(url: string, to: string): Promise<Counts> {
  return connected(url, async (client) => {
    const { folder } = (await client.query<{ folder: string }>("SELECT current_setting('data_directory') AS folder")).rows[0]!;
    if (!existsSync(join(folder, "PG_VERSION"))) throw new Error("Pliki bazy nie leżą na tym komputerze.");
    // Ends with this connection. Until then Postgres keeps the log that the copy needs.
    await client.query("SELECT pg_create_physical_replication_slot('backup_' || pg_backend_pid(), true, true)");
    await client.query("SELECT pg_backup_start(label => 'agent-hub', fast => true)");
    copyFolder(folder, to, (name) => LEFT_OUT.has(name) || name === CONTROL);
    copyFileSync(join(folder, "global", CONTROL), join(to, "global", CONTROL));
    const counts = await countRows(client);
    const { rows: [end] } = await client.query<{ labelfile: string; spcmapfile: string }>("SELECT labelfile, spcmapfile FROM pg_backup_stop(wait_for_archive => false)");
    if (end!.spcmapfile) throw new Error("Baza ma dane poza swoim folderem, a tego kopia nie obejmuje.");
    writeFileSync(join(to, "backup_label"), end!.labelfile, { mode: 0o600 });
    for (const name of readdirSync(join(folder, "pg_wal"))) if (SEGMENT.test(name)) copyFile(join(folder, "pg_wal", name), join(to, "pg_wal", name));
    return counts;
  });
}

/** Starts a Postgres of its own on a second copy, so the backup itself stays as it was. Returns the tables whose rows differ. */
export async function tryBackup(data: string, address: string, expected: Counts, port: number): Promise<string[]> {
  const folder = mkdtempSync(join(tmpdir(), "agent-hub-restore-"));
  try {
    copyFolder(data, join(folder, "data"));
    const { password, pathname } = new URL(address);
    const server = await startServer({ folder: join(folder, "data"), port, password: decodeURIComponent(password), fast: true });
    try {
      const found = await connected(Object.assign(new URL(server.url), { pathname }).href, countRows);
      return [...new Set([...Object.keys(expected), ...Object.keys(found)])].filter((name) => expected[name] !== found[name]);
    } finally {
      await server.stop();
    }
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

export const readCounts = (file: string): Counts => JSON.parse(readFileSync(file, "utf8")) as Counts;
