import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import pg from "pg";
import { addressFile, databaseUrl, rootFolder } from "./address";

const NAME = "agent_hub";
export const DEFAULT_PORT = 5490;

export interface ServerOptions {
  folder: string;
  port: number;
  password: string;
  /** For tests: the data may be lost with the computer's power. */
  fast?: boolean;
  /** Called when Postgres ends by itself. */
  onLost?: () => void;
}

/** Postgres from npm, with its data in a folder of ours, so that nobody has to install anything. */
export async function startServer({ folder, port, password, fast, onLost }: ServerOptions) {
  // Loaded only here: where the database is a server of its own, the programs of Postgres are not installed.
  const { default: EmbeddedPostgres } = await import("embedded-postgres");
  const said: string[] = [];
  const server = new EmbeddedPostgres({
    databaseDir: folder, port, user: NAME, password, persistent: true, authMethod: "scram-sha-256", autoRehydrateSymlinks: true,
    initdbFlags: ["--encoding=UTF8", "--locale=C"],
    postgresFlags: ["-c", "listen_addresses=127.0.0.1", "-c", "unix_socket_directories=", "-c", `max_connections=${fast ? 300 : 200}`, ...(fast ? ["-c", "fsync=off", "-c", "synchronous_commit=off", "-c", "full_page_writes=off"] : [])],
    onLog: (message) => void said.push(...String(message).split("\n").filter((line) => /FATAL|ERROR|PANIC/.test(line))),
    onError: (message) => void said.push(String(message)),
  });
  try {
    if (!existsSync(join(folder, "PG_VERSION"))) {
      mkdirSync(dirname(folder), { recursive: true, mode: 0o700 });
      await server.initialise();
    }
    await server.start();
  } catch (error) {
    throw new Error(`Postgres nie wystartował: ${said.at(-1) ?? String(error)}`, { cause: error });
  }
  const url = `postgres://${NAME}:${password}@127.0.0.1:${port}`;
  // Stays open for as long as the server works: its end is how we learn that the server is gone.
  const client = new pg.Client({ connectionString: `${url}/postgres` });
  let stopping = false;
  client.on("error", () => {});
  client.on("end", () => { if (!stopping) onLost?.(); });
  await client.connect();
  const { rowCount } = await client.query("SELECT 1 FROM pg_database WHERE datname = $1", [NAME]);
  if (!rowCount) await client.query(`CREATE DATABASE ${NAME}`);
  return {
    url: `${url}/${NAME}`,
    async stop() {
      stopping = true;
      await client.end().catch(() => {});
      await server.stop();
    },
  };
}

/** Where the database of this computer is. Made up on the first start, together with a password that only the owner of the files can read. */
export function localAddress(): string {
  if (process.env.DATABASE_URL?.trim()) return databaseUrl();
  const file = addressFile();
  mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
  try {
    writeFileSync(file, `postgres://${NAME}:${randomBytes(24).toString("hex")}@127.0.0.1:${DEFAULT_PORT}/${NAME}\n`, { mode: 0o600, flag: "wx" });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
  }
  return readFileSync(file, "utf8").trim();
}

export const dataFolder = () => process.env.DATABASE_DIR?.trim() || join(rootFolder(), ".local", "postgres");

/** Throws when the database is there but refuses the password: waiting would not help. */
export async function answers(url: string): Promise<boolean> {
  const client = new pg.Client({ connectionString: url, connectionTimeoutMillis: 1000 });
  client.on("error", () => {});
  try {
    await client.connect();
    await client.query("SELECT 1");
    return true;
  } catch (error) {
    if ((error as { code?: string }).code === "28P01") throw new Error(`Baza pod adresem ${new URL(url).host} odrzuca hasło. Hasło ustala się przed pierwszym startem bazy; późniejsza zmiana w ustawieniach jej nie dotyczy.`);
    return false;
  } finally {
    await client.end().catch(() => {});
  }
}
