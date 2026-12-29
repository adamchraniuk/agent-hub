import pg from "pg";
import { databaseUrl } from "./address";

export { databaseUrl } from "./address";

export interface Queries {
  all<Row>(sql: string, values?: unknown[]): Promise<Row[]>;
  one<Row>(sql: string, values?: unknown[]): Promise<Row | undefined>;
  /** The number of rows it changed. */
  run(sql: string, values?: unknown[]): Promise<number>;
}

export interface Database extends Queries {
  /** Everything or nothing. With `lock`, work under the same name goes one after another, in every process. */
  together<T>(work: (db: Queries) => Promise<T>, options?: { lock?: string | string[]; readOnly?: boolean }): Promise<T>;
  close(): Promise<void>;
}

export interface DatabaseOptions {
  /** The app's own part of the shared database. */
  schema: string;
  /** Run once each, in this order. A published one never changes; add the next one instead. */
  migrations: string[];
  url?: string;
  connections?: number;
}

const { TIMESTAMPTZ, INT8 } = pg.types.builtins;
const CONNECT_MS = 5000;
/** A thousand people come to a few programs, and Postgres accepts about a hundred connections. */
const CONNECTIONS = 10;

const types: pg.CustomTypesConfig = {
  getTypeParser: ((type: number, format?: "text" | "binary") => {
    if (format !== "binary" && type === TIMESTAMPTZ) return (value: string) => new Date(value).toISOString();
    if (format !== "binary" && type === INT8) return Number;
    return pg.types.getTypeParser(type, format as "text");
  }) as typeof pg.types.getTypeParser,
};

const quoted = (name: string) => {
  if (!/^[a-z][a-z0-9_]*$/.test(name)) throw new Error(`Bad schema name: ${name}`);
  return `"${name}"`;
};

/** For a library that wants connections of its own. Its unqualified names mean the tables of this schema. */
export function connections(schema: string, { url = databaseUrl(), max = CONNECTIONS, ...rest }: { url?: string; max?: number; types?: pg.CustomTypesConfig } = {}): pg.Pool {
  const pool = new pg.Pool({ connectionString: url, max, connectionTimeoutMillis: CONNECT_MS, application_name: schema, options: `-c search_path=${quoted(schema)}`, ...rest });
  // Without a listener a restart of Postgres would end the whole program. The next query opens a new connection.
  pool.on("error", (error) => console.error(`Database (${schema}):`, error.message));
  return pool;
}

/** Postgres stores no NUL character, and a pasted text may hold one. */
const NUL = /\u0000/g;
const clean = (value: unknown) => (typeof value === "string" ? value.replace(NUL, "") : value);
/** A value for a json or jsonb column. */
export const json = (value: unknown): string => JSON.stringify(value, (_key, inner: unknown) => clean(inner));

const queries = (on: Pick<pg.ClientBase, "query">): Queries => {
  const ask = (sql: string, values: unknown[] = []) => on.query(sql, values.map(clean));
  return {
    all: async <Row>(sql: string, values?: unknown[]) => (await ask(sql, values)).rows as Row[],
    one: async <Row>(sql: string, values?: unknown[]) => (await ask(sql, values)).rows[0] as Row | undefined,
    run: async (sql, values) => (await ask(sql, values)).rowCount ?? 0,
  };
};

async function transaction<T>(pool: pg.Pool, begin: string, work: (client: pg.PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  let broken: Error | undefined;
  try {
    await client.query(begin);
    const result = await work(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK").catch((cause: Error) => { broken = cause; });
    throw error;
  } finally {
    client.release(broken);
  }
}

const LOCK = "SELECT pg_advisory_xact_lock(hashtextextended($1, 0))";

export async function migrate(pool: pg.Pool, schema: string, migrations: string[]): Promise<void> {
  await transaction(pool, "BEGIN", async (client) => {
    // Programs that share a schema start at the same time.
    await client.query(LOCK, [`migrate:${schema}`]);
    await client.query(`CREATE SCHEMA IF NOT EXISTS ${quoted(schema)}`);
    await client.query("CREATE TABLE IF NOT EXISTS migrations (version INTEGER PRIMARY KEY, done_at TIMESTAMPTZ NOT NULL DEFAULT now())");
    const { rows } = await client.query<{ done: number }>("SELECT COALESCE(MAX(version), 0) AS done FROM migrations");
    for (let version = rows[0]!.done + 1; version <= migrations.length; version++) {
      await client.query(migrations[version - 1]!);
      await client.query("INSERT INTO migrations (version) VALUES ($1)", [version]);
    }
  });
}

/** Opens at once and connects with the first query, so an app can start before the database does. */
export function openDatabase({ schema, migrations, url, connections: max }: DatabaseOptions): Database {
  let opened: Promise<pg.Pool> | undefined;
  const pool = () => {
    opened ??= (async () => {
      const fresh = connections(schema, { url, max, types });
      try {
        await migrate(fresh, schema, migrations);
        return fresh;
      } catch (error) {
        opened = undefined;
        await fresh.end();
        throw error;
      }
    })();
    return opened;
  };
  const direct = async () => queries(await pool());
  return {
    all: async (sql, values) => (await direct()).all(sql, values),
    one: async (sql, values) => (await direct()).one(sql, values),
    run: async (sql, values) => (await direct()).run(sql, values),
    together: async (work, { lock, readOnly } = {}) =>
      transaction(await pool(), readOnly ? "BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY" : "BEGIN", async (client) => {
        // Always in one order, so that two pieces of work never wait for each other.
        for (const name of [lock ?? []].flat().sort()) await client.query(LOCK, [`${schema}:${name}`]);
        return work(queries(client));
      }),
    close: async () => {
      const last = opened;
      opened = undefined;
      await (await last?.catch(() => undefined))?.end();
    },
  };
}
