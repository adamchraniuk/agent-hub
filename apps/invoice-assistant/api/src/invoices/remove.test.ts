import { afterAll, expect, test } from "bun:test";
import { openAuditLog } from "audit-log";
import { openDatabase } from "database";
import { pdfOf } from "../evals/paper.ts";
import { openInvoices } from "../testing/app.ts";
import { modelThat } from "../testing/fakeModel.ts";
import { answerOf, paper, scanOf } from "../testing/papers.ts";

const noted = { ...paper, note: "Reklamacje w ciągu 14 dni" };
const api = await openInvoices({ today: "2026-12-30", model: modelThat({ reads: () => answerOf(noted) }).call });
const db = openDatabase({ schema: "invoices", migrations: [], url: api.database });
const log = openAuditLog("test", api.database);
afterAll(() => Promise.all([db.close(), log.close()]));

/** Every row of the schema as text. */
async function everything(): Promise<string> {
  const tables = await db.all<{ name: string }>("SELECT table_name AS name FROM information_schema.tables WHERE table_schema = 'invoices'");
  expect(tables.length).toBeGreaterThan(8);
  return (await Promise.all(tables.map(({ name }) => db.one<{ rows: string }>(`SELECT COALESCE(string_agg(one::text, ' '), '') AS rows FROM "${name}" AS one`)))).map((one) => one!.rows).join("\n");
}

test("an Invoice goes with its files, its findings and its history, and nothing of it stays", async () => {
  const ola = api.person("ola");
  await ola.office();
  await ola.add("first-secret.pdf", await pdfOf(noted));
  await ola.settled();
  await ola.add("second-secret.jpg", await scanOf("jpeg", noted));
  const files = await ola.settled();
  expect(files.map(({ known }) => known).toSorted()).toEqual([false, true]);
  const id = files[0]!.invoices[0]!.id;
  const { findings } = await ola.ask<{ findings: { id: string }[] }>(`invoices/${id}`);
  for (const finding of findings) await ola.send(`findings/${finding.id}/close`, { reason: "secret reason" });
  expect(findings.length).toBeGreaterThan(0);
  await ola.send("invoices/decide", { ids: [id], state: "rejected" });
  const secrets = ["first-secret", "second-secret", "secret reason", noted.number, "Skrzynka na chleb", noted.note, id];
  const before = await everything();
  for (const secret of secrets) expect(before).toContain(secret);
  const many = (await ola.list()).invoices.length;

  expect(await ola.ask(`invoices/${id}`, "DELETE")).toEqual({ invoices: [id] });
  const after = await everything();
  for (const secret of secrets) expect(after).not.toContain(secret);
  expect(await ola.imports()).toEqual([]);
  expect((await ola.list()).invoices).toHaveLength(many - 1);
  expect(await ola.status(`invoices/${id}`)).toBe(404);
  expect((await log.list({ event: "invoice-deleted" }))).toMatchObject([{ person: "ola", thing: id }]);

  await ola.add("again.pdf", await pdfOf(noted));
  expect((await ola.settled())[0]).toMatchObject({ state: "done", known: false });
});

test("the copy of the other Company goes too", async () => {
  const jan = api.person("jan");
  const [seller, buyer] = (await jan.office()).companies;
  const between = { ...noted, number: "MIEDZY/1", seller: { ...seller!, taxId: seller!.taxId }, buyer: { ...buyer!, taxId: buyer!.taxId } };
  const both = await openInvoices({ today: "2026-12-30", database: api.database, model: modelThat({ reads: () => answerOf(between) }).call, closing: () => {} });
  const same = both.person("maria");
  await same.add("between.pdf", await pdfOf(between));
  const [file] = await same.settled();
  const ids = file!.invoices.map((one) => one.id);
  expect(ids).toHaveLength(2);
  const { invoices } = await same.ask<{ invoices: string[] }>(`invoices/${ids[1]}`, "DELETE");
  expect(invoices.toSorted()).toEqual(ids.toSorted());
  for (const id of ids) expect(await same.status(`invoices/${id}`)).toBe(404);
  await both.stop();
});

test("somebody else's Invoice, and one that came from no file, stay", async () => {
  const eva = api.person("eva");
  await eva.add("mine.pdf", await pdfOf(noted));
  const id = (await eva.settled())[0]!.invoices[0]!.id;
  const igor = api.person("igor");
  const demo = (await igor.list()).invoices[0]!.id;
  expect(await igor.status(`invoices/${id}`, "DELETE")).toBe(404);
  expect(await igor.status("invoices/no-such-id", "DELETE")).toBe(404);
  expect(await igor.status(`invoices/${demo}`, "DELETE")).toBe(409);
  expect(await eva.status(`invoices/${id}`)).toBe(200);
  expect(await igor.status(`invoices/${demo}`)).toBe(200);
});
