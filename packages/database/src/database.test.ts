import { afterEach, expect, test } from "bun:test";
import { once } from "node:events";
import { createServer } from "node:net";
import { type Database, DatabaseUnavailable, isDatabaseFailure, json, openDatabase } from "./index";
import { answers } from "./server";
import { freePort, startTestPostgres, testDatabase } from "./testing";

const opened: Database[] = [];
afterEach(async () => { await Promise.all(opened.splice(0).map((db) => db.close())); });
const open = (url: string, migrations: string[], schema = "one") => {
  const db = openDatabase({ schema, migrations, url });
  opened.push(db);
  return db;
};
const NOTES = "CREATE TABLE notes (id BIGINT GENERATED ALWAYS AS IDENTITY, text TEXT NOT NULL, data JSONB, at TIMESTAMPTZ)";

test("programs that start at once run each migration once, and a later one is added to the same data", async () => {
  const url = await testDatabase();
  const many = Array.from({ length: 6 }, () => open(url, [NOTES, "INSERT INTO notes (text) VALUES ('first')"]));
  expect(await Promise.all(many.map((db) => db.all("SELECT text FROM notes")))).toEqual(many.map(() => [{ text: "first" }]));
  const newer = open(url, [NOTES, "INSERT INTO notes (text) VALUES ('first')", "ALTER TABLE notes ADD COLUMN extra INTEGER NOT NULL DEFAULT 7"]);
  expect(await newer.all("SELECT text, extra FROM notes")).toEqual([{ text: "first", extra: 7 }]);
});

test("a migration that fails leaves nothing behind", async () => {
  const url = await testDatabase();
  await expect(open(url, [NOTES, "CREATE TABLE broken (oops"]).all("SELECT 1")).rejects.toThrow();
  const db = open(url, [NOTES]);
  expect(await db.all("SELECT * FROM notes")).toEqual([]);
});

test("each app sees its own schema", async () => {
  const url = await testDatabase();
  const [one, two] = [open(url, [NOTES], "one"), open(url, [NOTES], "two")];
  await one.run("INSERT INTO notes (text) VALUES ('mine')");
  expect(await one.all("SELECT text FROM notes")).toHaveLength(1);
  expect(await two.all("SELECT text FROM notes")).toHaveLength(0);
});

test("times come back as ISO texts, counts as numbers, and a NUL character does not stop a save", async () => {
  const db = open(await testDatabase(), [NOTES]);
  const at = "2026-12-29T10:20:30.456Z";
  await db.run("INSERT INTO notes (text, data, at) VALUES ($1, $2, $3)", ["a\u0000b", json({ in: ["c\u0000d", null] }), at]);
  expect(await db.one("SELECT text, data, at, (SELECT COUNT(*) FROM notes) AS count FROM notes")).toEqual({ text: "ab", data: { in: ["cd", null] }, at, count: 1 });
});

test("an error takes back the whole transaction", async () => {
  const db = open(await testDatabase(), [NOTES]);
  await expect(db.together(async (inside) => {
    await inside.run("INSERT INTO notes (text) VALUES ('gone')");
    throw new Error("changed my mind");
  })).rejects.toThrow("changed my mind");
  expect(await db.all("SELECT * FROM notes")).toEqual([]);
});

test("work under one lock goes one after another, also from two programs", async () => {
  const url = await testDatabase();
  const programs = [open(url, [NOTES]), open(url, [NOTES])];
  await programs[0]!.run("INSERT INTO notes (text, data) VALUES ('counter', '0')");
  await Promise.all(Array.from({ length: 40 }, (_, i) => programs[i % 2]!.together(async (db) => {
    const { data } = (await db.one<{ data: number }>("SELECT data FROM notes"))!;
    await db.run("UPDATE notes SET data = $1", [json(data + 1)]);
  }, { lock: "counter" })));
  expect(await programs[0]!.one("SELECT data FROM notes")).toEqual({ data: 40 });
});

test("a database that was down at first is used once it is up", async () => {
  const url = await testDatabase();
  const name = new URL(url).pathname.slice(1);
  const admin = open(url, []);
  await admin.all("SELECT 1");
  const late = openDatabase({ schema: "one", migrations: [NOTES], url: url.replace(name, `${name}_late`) });
  opened.push(late);
  await expect(late.all("SELECT 1")).rejects.toThrow("does not exist");
  await admin.run(`CREATE DATABASE ${name}_late`);
  expect(await late.all("SELECT * FROM notes")).toEqual([]);
});

test("a text cut in the middle of an emoji is saved without the broken half", async () => {
  const db = open(await testDatabase(), [NOTES]);
  await db.run("INSERT INTO notes (text, data) VALUES ($1, $2)", ["ab😀".slice(0, 3), json({ cut: "ab😀".slice(0, 3), whole: "😀" })]);
  expect(await db.one("SELECT text, data FROM notes")).toEqual({ text: "ab", data: { cut: "ab", whole: "😀" } });
});

test("an app can tell the database's own errors from others, also when it does not answer", async () => {
  const away = await open("postgres://a:b@127.0.0.1:1/x", [NOTES]).all("SELECT 1").catch((error: unknown) => error);
  expect(away).toBeInstanceOf(DatabaseUnavailable);
  const db = open(await testDatabase(), [NOTES]);
  expect(isDatabaseFailure(await db.all("SELECT oops").catch((error: unknown) => error))).toBe(true);
  const own = new Error("mine");
  expect(await db.together(async () => { throw own; }).catch((error: unknown) => error)).toBe(own);
});

test("a wrong password is an error of its own, because waiting does not help", async () => {
  const url = new URL(await testDatabase());
  expect(await answers(url.href)).toBe(true);
  url.password = "wrong";
  await expect(answers(url.href)).rejects.toThrow("odrzuca hasło");
  expect(await answers("postgres://a:b@127.0.0.1:1/x")).toBe(false);
});

test("a password with signs of an address works when it comes apart from it", async () => {
  const url = new URL(await testDatabase());
  const password = "a#b/c?d%41";
  await open(url.href, []).run(`DO $$ BEGIN CREATE ROLE odd LOGIN PASSWORD '${password}'; EXCEPTION WHEN duplicate_object THEN NULL; END $$`);
  url.username = "odd"; url.password = "";
  process.env.PGPASSWORD = password;
  try { expect(await answers(url.href)).toBe(true); } finally { delete process.env.PGPASSWORD; }
});

test("a test database finds another port when the first one is taken", async () => {
  const taken = createServer().listen(0, "127.0.0.1");
  await once(taken, "listening");
  const { port } = taken.address() as { port: number };
  const asked: number[] = [];
  const server = await startTestPostgres(async () => { asked.push(asked.length ? await freePort() : port); return asked.at(-1)!; });
  try {
    expect(asked).toHaveLength(2);
    expect(new URL(server.url).port).toBe(String(asked[1]));
  } finally {
    await server.stop();
    taken.close();
  }
});
