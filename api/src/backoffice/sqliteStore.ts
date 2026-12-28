import { Database } from "bun:sqlite";
import { closeSync, mkdirSync, openSync } from "node:fs";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import type { Customer, OrderRequest, StockRequest } from "../../../shared/types.ts";
import { createMemoryCustomers, createMemoryOrderRequests, type RandomBytes } from "./memory.ts";
import type { Customers, OrderRequests } from "./types.ts";

/** `BACKOFFICE_DB_PATH` overrides it. */
export const DEFAULT_BACKOFFICE_DB_PATH = fileURLToPath(new URL("../../../.local/backoffice.sqlite", import.meta.url));

export type BackofficeSnapshot = {
  /** Accounts that are not in the seed: the ones created in the chat. */
  customers: Customer[];
  orderRequests: OrderRequest[];
  /** Recount requests with their counts; absent in a database saved before they were stored. */
  stockRequests?: StockRequest[];
};

export type SavedStockRequests = { load(): StockRequest[]; save(requests: StockRequest[]): void };

type Stores = { customers: Customers; orderRequests: OrderRequests };

// Seed accounts always come from data/customers.json, so a fix there reaches a database saved earlier;
// only what the app created or changed is stored.
export function createSqliteBackoffice(
  path: string,
  seedCustomers: Customer[],
  randomBytes?: RandomBytes,
): Stores & { stockRequests: SavedStockRequests; close(): void } {
  if (path !== ":memory:") {
    mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
    closeSync(openSync(path, "a", 0o600));
  }
  const db = new Database(path, { strict: true });
  db.run("PRAGMA busy_timeout = 5000");
  db.run(`CREATE TABLE IF NOT EXISTS backoffice_state (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    snapshot TEXT NOT NULL
  )`);
  const empty: BackofficeSnapshot = { customers: [], orderRequests: [] };
  db.run("INSERT OR IGNORE INTO backoffice_state (id, snapshot) VALUES (1, ?)", [JSON.stringify(empty)]);
  const select = db.query<{ snapshot: string }, []>("SELECT snapshot FROM backoffice_state WHERE id = 1");
  const update = db.query("UPDATE backoffice_state SET snapshot = ? WHERE id = 1");
  const seedIds = new Set(seedCustomers.map((customer) => customer.id.toUpperCase()));

  function saved(): BackofficeSnapshot {
    const row = select.get();
    if (!row) throw new Error("Back office database has no saved state");
    return JSON.parse(row.snapshot);
  }
  function load(snapshot = saved()): Stores {
    return {
      customers: createMemoryCustomers([...seedCustomers, ...snapshot.customers]),
      orderRequests: createMemoryOrderRequests(randomBytes, snapshot.orderRequests),
    };
  }
  function read<Result>(apply: (stores: Stores) => Result): Result {
    return apply(load());
  }
  function change<Result>(apply: (stores: Stores) => Result): Result {
    return db.transaction(() => {
      const before = saved();
      const stores = load(before);
      const result = apply(stores);
      const snapshot: BackofficeSnapshot = {
        ...before,
        customers: stores.customers.list().filter((customer) => !seedIds.has(customer.id.toUpperCase())),
        orderRequests: stores.orderRequests.list(),
      };
      update.run(JSON.stringify(snapshot));
      return result;
    }).immediate();
  }

  // Fails at start, not in the middle of a chat, when a saved account's id is now taken by the seed.
  read(() => undefined);

  return {
    customers: {
      get: (id) => read(({ customers }) => customers.get(id)),
      list: () => read(({ customers }) => customers.list()),
      search: (query, limit, matchBy) => read(({ customers }) => customers.search(query, limit, matchBy)),
      add: (customer) => change(({ customers }) => customers.add(customer)),
    },
    orderRequests: {
      list: () => read(({ orderRequests }) => orderRequests.list()),
      get: (id) => read(({ orderRequests }) => orderRequests.get(id)),
      add: (draft, createdAt) => change(({ orderRequests }) => orderRequests.add(draft, createdAt)),
      decide: (id, decision, decidedAt) => change(({ orderRequests }) => orderRequests.decide(id, decision, decidedAt)),
      cancel: (id, cancelledAt) => change(({ orderRequests }) => orderRequests.cancel(id, cancelledAt)),
      amend: (id, amendment, amendedAt) => change(({ orderRequests }) => orderRequests.amend(id, amendment, amendedAt)),
    },
    stockRequests: {
      load: () => saved().stockRequests ?? [],
      save: (stockRequests) => {
        db.transaction(() => update.run(JSON.stringify({ ...saved(), stockRequests } satisfies BackofficeSnapshot))).immediate();
      },
    },
    close: () => db.close(),
  };
}
