import { randomUUID } from "node:crypto";
import { type Database, openDatabase, type Queries } from "database";
import type { Source } from "./context";
import { priceOf, type Tokens } from "./prices";
import { shared } from "./shared";

export type Outcome = "ok" | "limit" | "timeout" | "aborted" | "failed";

export interface CallRow extends Tokens {
  at: Date;
  app: string;
  purpose: string | null;
  /** As in the setting, such as "claude-code:opus". */
  model: string;
  /** As the provider names it. */
  modelId: string;
  billing: "subscription" | "api";
  ms: number;
  outcome: Outcome;
  costUsd: number | null;
  costFrom: "prices" | "claude-code" | null;
  run: string | null;
  person: string | null;
  source: Source;
}

const MIGRATIONS = [
  `CREATE TABLE calls (
     id UUID PRIMARY KEY, at TIMESTAMPTZ NOT NULL, app TEXT NOT NULL, purpose TEXT, model TEXT NOT NULL, model_id TEXT NOT NULL, billing TEXT NOT NULL,
     input INTEGER NOT NULL, cache_read INTEGER NOT NULL, cache_write INTEGER NOT NULL, output INTEGER NOT NULL, ms INTEGER NOT NULL, outcome TEXT NOT NULL,
     cost_usd DOUBLE PRECISION, cost_from TEXT, run_id TEXT, person TEXT, source TEXT NOT NULL);
   CREATE INDEX calls_by_time ON calls (at DESC);
   CREATE INDEX calls_by_run ON calls (run_id) WHERE run_id IS NOT NULL;`,
];
const CONNECTIONS = 2;
const PAUSE_MS = 60_000;

export const openUsageDatabase = (url?: string): Database => openDatabase({ schema: "usage", migrations: MIGRATIONS, url, connections: CONNECTIONS });

/** For tests: without it a test writes nothing, so it can never reach the real database. */
export const useUsageDatabase = (db: Database | undefined): void => { Object.assign(shared(), { db, pausedUntil: 0 }); };

const database = (): Database => (shared().db ??= openUsageDatabase());

/** Never holds up or breaks the answer. When the database does not answer, nothing is written for a minute. */
export function writeCall(row: CallRow): void {
  const state = shared();
  if (Date.now() < state.pausedUntil || (!state.db && process.env.NODE_ENV === "test")) return;
  const writing: Promise<void> = database().run(
    `INSERT INTO calls (id, at, app, purpose, model, model_id, billing, input, cache_read, cache_write, output, ms, outcome, cost_usd, cost_from, run_id, person, source)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18)`,
    [randomUUID(), row.at.toISOString(), row.app, row.purpose, row.model, row.modelId, row.billing, row.input, row.cacheRead, row.cacheWrite, row.output, row.ms, row.outcome, row.costUsd, row.costFrom, row.run, row.person, row.source],
  ).then(() => {}, (error: unknown) => {
    state.pausedUntil = Date.now() + PAUSE_MS;
    console.error("Model usage is not saved for a minute:", error instanceof Error ? error.message : error);
  }).finally(() => state.writing.delete(writing));
  state.writing.add(writing);
}

/** For a script: waits for the last rows and lets the program end. */
export async function endUsage(): Promise<void> {
  const state = shared();
  await Promise.all(state.writing);
  await state.db?.close();
}

export interface UsageSum extends Tokens {
  key: string;
  calls: number;
  /** The provider refused or did not answer. */
  failed: number;
  /** Stopped or out of time. The provider does not say how many tokens these took. */
  cutOff: number;
  apiUsd: number;
  /** What the calls through a subscription would cost with a key. Nobody pays it. */
  subscriptionUsd: number;
  /** Calls with an answer whose cost is not known. */
  unpriced: number;
}

const SUMS = `COUNT(*) AS calls, COUNT(*) FILTER (WHERE outcome IN ('failed', 'limit')) AS failed, COUNT(*) FILTER (WHERE outcome IN ('aborted', 'timeout')) AS "cutOff",
  COALESCE(SUM(input), 0) AS input, COALESCE(SUM(cache_read), 0) AS "cacheRead", COALESCE(SUM(cache_write), 0) AS "cacheWrite", COALESCE(SUM(output), 0) AS output,
  COALESCE(SUM(cost_usd) FILTER (WHERE billing = 'api'), 0) AS "apiUsd", COALESCE(SUM(cost_usd) FILTER (WHERE billing = 'subscription'), 0) AS "subscriptionUsd",
  COUNT(*) FILTER (WHERE outcome = 'ok' AND cost_usd IS NULL) AS unpriced`;

const PARTS = { app: "app", model: "model", purpose: "app || ':' || COALESCE(purpose, '')", source: "source", person: "COALESCE(person, '')" };
const MOST = 50;

export interface UsageReport {
  total: UsageSum;
  /** Calls of tests of models in the same time, whether they are in the sums or not. */
  evalCalls: number;
  by: Record<"day" | keyof typeof PARTS, UsageSum[]>;
}

/** Sums of everything since a moment, with the days of the given time zone. Tests of models only when asked. */
export function usageReport({ from, zone, evals = false }: { from: string; zone: string; evals?: boolean }): Promise<UsageReport> {
  return database().together(async (db) => {
    const WHERE = "WHERE at >= $1 AND ($2::boolean OR source <> 'eval')";
    const parts = async (name: keyof typeof PARTS) => db.all<UsageSum>(`SELECT ${PARTS[name]} AS key, ${SUMS} FROM calls ${WHERE} GROUP BY 1 ORDER BY calls DESC, key LIMIT ${MOST}`, [from, evals]);
    return {
      total: (await db.one<UsageSum>(`SELECT '' AS key, ${SUMS} FROM calls ${WHERE}`, [from, evals]))!,
      evalCalls: (await db.one<{ count: number }>("SELECT COUNT(*) AS count FROM calls WHERE at >= $1 AND source = 'eval'", [from]))!.count,
      by: {
        day: await db.all<UsageSum>(`SELECT to_char(at AT TIME ZONE $3, 'YYYY-MM-DD') AS key, ${SUMS} FROM calls ${WHERE} GROUP BY 1 ORDER BY 1 DESC`, [from, evals, zone]),
        app: await parts("app"), model: await parts("model"), purpose: await parts("purpose"), source: await parts("source"), person: await parts("person"),
      },
    };
  }, { readOnly: true });
}

/** What one task of the hub took, for each app and model. */
export const usageOfRun = (run: string): Promise<(UsageSum & { app: string })[]> =>
  database().all(`SELECT app, model AS key, ${SUMS} FROM calls WHERE run_id = $1 GROUP BY app, model ORDER BY MIN(at), app, model`, [run]);

/** Fills in the costs that were not known at the time of the call. Never changes a known one. Returns how many it filled in. */
export async function reprice(db: Queries): Promise<number> {
  const rows = await db.all<Tokens & { id: string; at: string; modelId: string; usualId: string }>(`SELECT id, at, model_id AS "modelId", split_part(model, ':', 2) AS "usualId", input, cache_read AS "cacheRead", cache_write AS "cacheWrite", output
    FROM calls WHERE cost_usd IS NULL AND billing = 'api' AND outcome = 'ok'`);
  let filled = 0;
  for (const { id, at, modelId, usualId, ...tokens } of rows) {
    const cost = priceOf(modelId, tokens, new Date(at)) ?? priceOf(usualId, tokens, new Date(at));
    if (cost !== null) filled += await db.run("UPDATE calls SET cost_usd = $1, cost_from = 'prices' WHERE id = $2 AND cost_usd IS NULL", [cost, id]);
  }
  return filled;
}
