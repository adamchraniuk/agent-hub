import { type Database, openDatabase, type Queries } from "database";

// The columns next to `data` are computed from it by Postgres, so the two can never disagree.
// `json`, not `jsonb`, where the order of the keys matters: the seeds are compared with what was saved as text.
const MIGRATIONS = [
  `
  CREATE TABLE customers (
    id TEXT GENERATED ALWAYS AS (data->>'id') STORED PRIMARY KEY,
    number BIGINT GENERATED ALWAYS AS IDENTITY,
    data JSONB NOT NULL
  );

  CREATE TABLE order_requests (
    id TEXT GENERATED ALWAYS AS (data->>'id') STORED PRIMARY KEY,
    number BIGINT GENERATED ALWAYS AS IDENTITY,
    customer_id TEXT GENERATED ALWAYS AS (data->'customer'->>'id') STORED NOT NULL,
    data JSONB NOT NULL
  );
  CREATE INDEX order_requests_of_customer ON order_requests (customer_id, number);

  CREATE TABLE stock_requests (
    id TEXT GENERATED ALWAYS AS (data->>'id') STORED PRIMARY KEY,
    number BIGINT GENERATED ALWAYS AS IDENTITY,
    sku TEXT GENERATED ALWAYS AS (data->>'sku') STORED NOT NULL,
    status TEXT GENERATED ALWAYS AS (data->>'status') STORED NOT NULL,
    data JSONB NOT NULL
  );
  CREATE UNIQUE INDEX stock_requests_one_open ON stock_requests (sku) WHERE status = 'open';
  CREATE INDEX stock_requests_last_count ON stock_requests (sku, number DESC) WHERE status = 'resolved';

  CREATE TABLE conversations (
    id TEXT GENERATED ALWAYS AS (data->>'id') STORED PRIMARY KEY,
    number BIGINT GENERATED ALWAYS AS IDENTITY,
    data JSON NOT NULL
  );

  CREATE TABLE workspaces (
    name TEXT PRIMARY KEY,
    snapshot JSON NOT NULL
  );
  `,
];

export const openNorthdeskDatabase = (url?: string): Database => openDatabase({ schema: "northdesk", migrations: MIGRATIONS, url });

/** Held until the transaction ends. */
export const hold = (db: Queries, name: string) => db.run("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [`northdesk:${name}`]);
