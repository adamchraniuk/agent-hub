import { afterAll, expect, test } from "bun:test";
import { openDatabase } from "database";
import type { Invoice } from "../../../shared/types.ts";
import { openInvoices, TEST_KEY } from "../testing/app.ts";
import { Safe } from "./sealed.ts";

const bakery = await Bun.file(new URL("../../../samples/cost-bakery.xml", import.meta.url)).text();
const nobody = bakery.replace("OR/2026/12/308", "OR/9").replace("Kwarcowa Piekarnia", "Pracownia Cicha Sowa").replace("0048757499", "0051203316");
const SELLER = "Opakowania Ryś";
const today = "2026-12-30";
const api = await openInvoices({ today });
const db = openDatabase({ schema: "invoices", migrations: [], url: api.database });
afterAll(() => db.close());

type Row = { id: string; content: Buffer; read: Buffer | null; sealed: boolean };
const rows = (owner: string) => db.all<Row>("SELECT id, content, read, sealed FROM imports WHERE owner = $1 ORDER BY position", [owner]);
const original = async (who: ReturnType<typeof api.person>, id: string) => {
  const response = await fetch(who.address(`invoices/${id}/original`), { headers: who.session });
  return [response.status, await response.text()] as const;
};
async function withFiles(name: string) {
  const who = api.person(name);
  await who.add("bakery.xml", bakery);
  await who.add("nobody.xml", nobody);
  await who.settled();
  return who;
}

test("the database keeps neither the file nor what was read as they are, and the person gets the file byte for byte", async () => {
  const ola = await withFiles("ola");
  const [done, waits] = await rows("ola");
  for (const value of [done!.content, waits!.content, waits!.read!]) {
    expect(value.includes(SELLER)).toBe(false);
    expect(value.includes("Faktura")).toBe(false);
  }
  const { id } = (await ola.imports()).find(({ name }) => name === "bakery.xml")!.invoices[0]!;
  expect(await original(ola, id)).toEqual([200, bakery]);
});

test("what was saved before there was a key is sealed when somebody needs a file", async () => {
  const jan = await withFiles("jan");
  const safe = new Safe(Buffer.from(TEST_KEY, "hex"));
  for (const { id, content, read } of await rows("jan")) {
    await db.run("UPDATE imports SET sealed = false, content = $2, read = $3 WHERE id = $1", [id, safe.open(`${id}/content`, content), read && safe.open(`${id}/read`, read)]);
  }
  expect((await rows("jan"))[0]!.content.toString()).toBe(bakery);
  const later = await openInvoices({ today, database: api.database, closing: (close) => void closing.push(close) });
  const again = later.person("jan");
  const files = await again.imports();
  expect(files.find(({ name }) => name === "nobody.xml")).toMatchObject({ state: "no_company", sides: { buyer: { name: "Pracownia Cicha Sowa" } } });
  expect((await rows("jan")).map(({ sealed, content }) => [sealed, content.includes(SELLER)])).toEqual([[true, false], [true, false]]);
  expect(await original(again, files.find(({ name }) => name === "bakery.xml")!.invoices[0]!.id)).toEqual([200, bakery]);
});

test("a file moved to another import does not open", async () => {
  const ewa = await withFiles("ewa");
  const [done, waits] = await rows("ewa");
  await db.run("UPDATE imports SET content = $2 WHERE id = $1", [done!.id, waits!.content]);
  const { id } = (await ewa.imports()).find(({ name }) => name === "bakery.xml")!.invoices[0]!;
  expect((await original(ewa, id))[0]).toBe(500);
});

test("with another key the list works, and the files wait for the right one", async () => {
  const iga = await withFiles("iga");
  const before = await rows("iga");
  const wrong = await openInvoices({ today, database: api.database, originalsKey: "b2".repeat(32), closing: (close) => void closing.push(close) });
  const there = wrong.person("iga");
  const files = await there.imports();
  expect(files.find(({ name }) => name === "nobody.xml")).toMatchObject({ state: "no_company", sides: null });
  const { id } = files.find(({ name }) => name === "bakery.xml")!.invoices[0]!;
  expect(await there.ask<Invoice>(`invoices/${id}`)).toMatchObject({ number: "OR/2026/12/308" });
  const [status, said] = await original(there, id);
  expect([status, said]).toEqual([503, expect.stringContaining("originals.key")]);
  expect(await there.status("imports/file?name=a.xml", "POST")).not.toBe(201);
  expect(await rows("iga")).toEqual(before);
});

const closing: (() => Promise<void>)[] = [];
afterAll(async () => { for (const close of closing) await close(); });
