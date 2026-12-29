import { expect, onTestFinished, test } from "bun:test";
import { type Database, openDatabase } from "database";
import { testDatabase } from "database/testing";
import type { Conversation, OrderRequest } from "../../../shared/types.ts";
import { createDeps, CUSTOMERS, PRODUCTS, STOCK } from "../agent/fixtures.ts";
import { openBackofficeStore } from "../backoffice/databaseStore.ts";
import { BACKOFFICE } from "../backoffice/tokens.ts";
import { openQualityStore } from "../quality/databaseStore.ts";
import { chat, seed } from "../quality/fixtures.ts";
import { QUALITY_STORE } from "../quality/tokens.ts";
import { openApp } from "../testing/app.ts";
import { MIGRATIONS } from "./database.ts";

const MANY = 20_000;
const FAST_MS = 300;

function connect(url: string, migrations = MIGRATIONS): Database {
  const database = openDatabase({ schema: "northdesk", migrations, url });
  onTestFinished(() => database.close());
  return database;
}

/** Remembers what the program asked for and how much came back. */
function watched(database: Database) {
  const asked: { sql: string; values: unknown[]; rows: number; bytes: number }[] = [];
  const all: Database["all"] = async (sql, values = []) => {
    const rows = await database.all<never>(sql, values);
    asked.push({ sql, values, rows: rows.length, bytes: JSON.stringify(rows).length });
    return rows;
  };
  const plan = async (table: string) => {
    const query = asked.findLast(({ sql }) => sql.includes(`FROM ${table}`))!;
    return JSON.stringify(await database.all(`EXPLAIN ${query.sql}`, query.values));
  };
  return { database: { ...database, all }, asked, plan };
}

async function timed<Result>(work: () => Promise<Result>): Promise<[Result, number]> {
  const start = performance.now();
  return [await work(), performance.now() - start];
}

const day = (step: string) => `to_char(timestamp '2027-01-01' + ${step} * interval '1 minute', 'YYYY-MM-DD"T"HH24:MI:SS".000Z"')`;

/** A database of the first version, full before the program that pages its lists opens it. */
async function fullDatabase(): Promise<string> {
  const url = await testDatabase();
  const old = connect(url, MIGRATIONS.slice(0, 1));
  const conversation: Conversation = chat("", { source: "chat", title: "Papier", turns: [{ type: "message", speaker: "customer", text: "x".repeat(3000) }] });
  await old.run(
    `INSERT INTO conversations (data) SELECT (($1::jsonb || jsonb_build_object('id', 'CH-' || n, 'startedAt', ${day("n")}))
       || CASE WHEN n % 5000 = 0 THEN '{"mark":{"value":"bad"}}'::jsonb ELSE '{}'::jsonb END)::json FROM generate_series(1, $2::int) n`,
    [JSON.stringify(conversation), MANY],
  );
  const request: Partial<OrderRequest> = { customer: { id: "CUS-0001", company: "Biuro", city: "Gdynia" }, lines: [], total: 1 };
  await old.run(
    `INSERT INTO order_requests (data) SELECT $1::jsonb || jsonb_build_object('id', 'OR-' || n, 'createdAt', ${day("n")})
       || CASE WHEN n % 10000 = 0 THEN '{"status":"open"}'::jsonb ELSE jsonb_build_object('status', 'accepted', 'decidedAt', ${day("(n + 5)")}) END
     FROM generate_series(1, $2::int) n`,
    [JSON.stringify(request), MANY],
  );
  await old.run("ANALYZE");
  await old.close();
  return url;
}

test("20,000 chats and requests: a list reads one page of short rows, also in a database filled before", async () => {
  const { database, asked, plan } = watched(connect(await fullDatabase()));
  const quality = await openQualityStore(database, seed());
  const backoffice = await openBackofficeStore(database, { customers: CUSTOMERS, products: PRODUCTS, stock: STOCK });
  const { send } = await openApp(new Map<symbol, unknown>([[QUALITY_STORE, quality], [BACKOFFICE, { ...createDeps(), ...backoffice }]]));
  asked.length = 0;

  const list = async (path: string) => {
    const [{ status, body }, took] = await timed(() => send<any>("GET", path));
    expect([path, status]).toEqual([path, 200]);
    expect(took).toBeLessThan(FAST_MS);
    return body;
  };

  const newest = await list("quality/conversations");
  expect(newest.items.map((item: Conversation) => item.id)).toEqual(Array.from({ length: 50 }, (_, index) => `CH-${MANY - index}`));
  expect(newest.items[0]).toEqual({ id: "CH-20000", kind: "customer_chat", title: "Papier", startedAt: expect.any(String), source: "chat", mark: { value: "bad" }, turns: 1, labels: 0 });
  expect(newest.items[1]).not.toHaveProperty("mark");
  const older = await list(`quality/conversations?after=${encodeURIComponent(newest.next)}`);
  expect(older.items[0].id).toBe(`CH-${MANY - 50}`);
  expect(await plan("conversations")).toContain("conversations_newest");

  expect((await quality.markedConversations()).map((item) => [item.id, item.turns.length])).toEqual([["CH-20000", 1], ["CH-15000", 1], ["CH-10000", 1], ["CH-5000", 1]]);
  expect(await plan("conversations")).toContain("conversations_marked");

  expect((await list("order-requests")).map((item: OrderRequest) => item.id)).toEqual(["OR-10000", "OR-20000"]);
  expect(await plan("order_requests")).toContain("order_requests_open");
  const decided = await list("order-requests/decided");
  expect(decided.items.map((item: OrderRequest) => item.id)).toEqual(Array.from({ length: 50 }, (_, index) => `OR-${MANY - 1 - index}`));
  expect((await list(`order-requests/decided?after=${encodeURIComponent(decided.next)}`)).items[0].id).toBe(`OR-${MANY - 51}`);
  expect(await plan("order_requests")).toContain("order_requests_decided");

  const account = await list("customers/CUS-0001");
  expect(account.orderRequests).toHaveLength(50);
  expect((await list(`customers/CUS-0001?after=${encodeURIComponent(account.nextRequests)}`)).orderRequests[0].id).toBe(`OR-${MANY - 50}`);

  expect(Math.max(...asked.map(({ rows }) => rows))).toBeLessThanOrEqual(51);
  const summaries = asked.filter(({ sql }) => sql.includes("FROM conversations") && !sql.includes("mark IS NOT NULL"));
  expect(summaries.length).toBeGreaterThan(0);
  for (const { sql, bytes } of summaries) {
    expect(sql).not.toMatch(/\bdata\b/);
    expect(bytes).toBeLessThan(15_000);
  }
});
