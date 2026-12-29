import { Database } from "bun:sqlite";
import { closeSync, mkdirSync, openSync } from "node:fs";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { createMemoryQualityStore, type QualitySeed, type QualitySnapshot, type QualityStore } from "./store.ts";

export const DEFAULT_QUALITY_DB_PATH = fileURLToPath(new URL("../../../.local/quality.sqlite", import.meta.url));

export function createSqliteQualityStore(
  path: string,
  seed: QualitySeed,
  initialSnapshot?: QualitySnapshot,
): QualityStore & { close(): void } {
  if (path !== ":memory:") {
    mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
    closeSync(openSync(path, "a", 0o600));
  }
  const db = new Database(path, { strict: true });
  db.run("PRAGMA busy_timeout = 5000");
  // Keep the entire workspace consistent and reuse the memory store's domain rules.
  db.run(`CREATE TABLE IF NOT EXISTS quality_state (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    snapshot TEXT NOT NULL
  )`);
  const select = db.query<{ snapshot: string }, []>("SELECT snapshot FROM quality_state WHERE id = 1");
  if (!select.get()) {
    const snapshot = initialSnapshot ?? createMemoryQualityStore(seed).snapshot();
    db.run("INSERT OR IGNORE INTO quality_state (id, snapshot) VALUES (1, ?)", [JSON.stringify(snapshot)]);
  }

  const update = db.query("UPDATE quality_state SET snapshot = ? WHERE id = 1");
  function read() {
    const row = select.get();
    if (!row) throw new Error("Quality database has no saved state");
    const snapshot: QualitySnapshot = JSON.parse(row.snapshot);
    return createMemoryQualityStore(seed, undefined, snapshot);
  }
  function change<Result>(apply: (store: QualityStore) => Result): Result {
    return db.transaction(() => {
      const store = read();
      const result = apply(store);
      update.run(JSON.stringify(store.snapshot()));
      return result;
    }).immediate();
  }

  // Writes back what the seed added to a database saved before the seed grew (see createMemoryQualityStore).
  change(() => undefined);

  return {
    listRules: () => read().listRules(),
    getRule: (id) => read().getRule(id),
    createRule: (rule) => change((store) => store.createRule(rule)),
    updateRule: (id, patch) => change((store) => store.updateRule(id, patch)),
    discardRule: (id) => change((store) => store.discardRule(id)),
    listConversations: () => read().listConversations(),
    getConversation: (id) => read().getConversation(id),
    saveConversation: (conversation) => change((store) => store.saveConversation(conversation)),
    setMark: (id, mark) => change((store) => store.setMark(id, mark)),
    addEvaluation: (evaluation) => change((store) => store.addEvaluation(evaluation)),
    listEvaluations: (id) => read().listEvaluations(id),
    setLabel: (id, ruleId, label) => change((store) => store.setLabel(id, ruleId, label)),
    listLabels: (id) => read().listLabels(id),
    close: () => db.close(),
  };
}
