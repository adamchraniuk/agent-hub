import { type Database, openDatabase, type Queries } from "database";

// The columns next to `data` are computed from it by Postgres, so the two can never disagree.
// `json`, not `jsonb`, where the order of the keys matters: the seeds are compared with what was saved as text.
export const MIGRATIONS = [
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
  `
  ALTER TABLE conversations
    ADD kind TEXT GENERATED ALWAYS AS (data->>'kind') STORED,
    ADD title TEXT GENERATED ALWAYS AS (data->>'title') STORED,
    ADD source TEXT GENERATED ALWAYS AS (data->>'source') STORED,
    ADD started_at TEXT COLLATE "C" GENERATED ALWAYS AS (data->>'startedAt') STORED,
    ADD turns INTEGER GENERATED ALWAYS AS (json_array_length(data->'turns')) STORED,
    ADD mark JSON GENERATED ALWAYS AS (data->'mark') STORED;
  CREATE INDEX conversations_newest ON conversations (started_at DESC, id COLLATE "C" DESC);
  CREATE INDEX conversations_marked ON conversations (started_at DESC, id COLLATE "C" DESC) WHERE mark IS NOT NULL;

  ALTER TABLE order_requests
    ADD status TEXT GENERATED ALWAYS AS (data->>'status') STORED,
    ADD decided_at TEXT COLLATE "C" GENERATED ALWAYS AS (COALESCE(data->>'decidedAt', data->>'createdAt')) STORED;
  CREATE INDEX order_requests_open ON order_requests (number) WHERE status = 'open';
  CREATE INDEX order_requests_decided ON order_requests (decided_at DESC, id COLLATE "C" DESC) WHERE status <> 'open';
  `,
];

export const openNorthdeskDatabase = (url?: string): Database => openDatabase({ schema: "northdesk", migrations: MIGRATIONS, url });

/** Held until the transaction ends. */
export const hold = (db: Queries, name: string) => db.run("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [`northdesk:${name}`]);
