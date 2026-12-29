import { Database } from "bun:sqlite";
import { closeSync, mkdirSync, openSync } from "node:fs";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import type { Scenario } from "./types.ts";
import { createMemoryScenarioStore, type ScenarioSnapshot, type ScenarioStore } from "./store.ts";

/** `SCENARIOS_DB_PATH` overrides it. */
export const DEFAULT_SCENARIOS_DB_PATH = fileURLToPath(new URL("../../../.local/scenarios.sqlite", import.meta.url));

export function scenariosDbPath(env: Record<string, string | undefined> = process.env): string {
  return env.SCENARIOS_DB_PATH || DEFAULT_SCENARIOS_DB_PATH;
}

// Same approach as the quality workspace: one JSON snapshot in one row, read and written inside a
// transaction, so the memory store's rules (id allocation, seed merge, run pruning) apply unchanged.
export function createSqliteScenarioStore(path: string, seed: Scenario[]): ScenarioStore & { close(): void } {
  if (path !== ":memory:") {
    mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
    closeSync(openSync(path, "a", 0o600));
  }
  const db = new Database(path, { strict: true });
  db.run("PRAGMA busy_timeout = 5000");
  db.run(`CREATE TABLE IF NOT EXISTS scenario_state (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    snapshot TEXT NOT NULL
  )`);
  const select = db.query<{ snapshot: string }, []>("SELECT snapshot FROM scenario_state WHERE id = 1");
  if (!select.get()) {
    db.run("INSERT OR IGNORE INTO scenario_state (id, snapshot) VALUES (1, ?)", [
      JSON.stringify(createMemoryScenarioStore(seed).snapshot()),
    ]);
  }
  const update = db.query("UPDATE scenario_state SET snapshot = ? WHERE id = 1");

  function read() {
    const row = select.get();
    if (!row) throw new Error("The scenario database has no saved state");
    return createMemoryScenarioStore(seed, undefined, JSON.parse(row.snapshot) as ScenarioSnapshot);
  }
  function change<Result>(apply: (store: ScenarioStore) => Result): Result {
    return db
      .transaction(() => {
        const store = read();
        const result = apply(store);
        update.run(JSON.stringify(store.snapshot()));
        return result;
      })
      .immediate();
  }

  // Writes back the seed scenarios a database saved before the seed grew.
  change(() => undefined);

  return {
    list: () => read().list(),
    get: (id) => read().get(id),
    create: (draft) => change((store) => store.create(draft)),
    update: (id, patch) => change((store) => store.update(id, patch)),
    remove: (id) => change((store) => store.remove(id)),
    addRun: (run) => change((store) => store.addRun(run)),
    runs: (id) => read().runs(id),
    summaries: () => read().summaries(),
    createBatch: (meta, scenarios) => change((store) => store.createBatch(meta, scenarios)),
    finishBatch: (id, at) => change((store) => store.finishBatch(id, at)),
    listBatches: () => read().listBatches(),
    getBatch: (id) => read().getBatch(id),
    setBaseline: (id, at) => change((store) => store.setBaseline(id, at)),
    baselines: () => read().baselines(),
    close: () => db.close(),
  };
}
