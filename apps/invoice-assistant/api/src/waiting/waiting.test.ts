import { afterAll, expect, test } from "bun:test";
import type { FindingList, WaitingThing, WaitingThings } from "../../../shared/types.ts";
import { openInvoicesDatabase } from "../core/database.ts";
import { openInvoices } from "../testing/app.ts";
import { letterOf, modelThat } from "../testing/fakeModel.ts";

const model = modelThat({ reads: () => ({ wants: "message", company: "Northdesk", month: "2026-10" }), drafts: ({ matters }) => letterOf(matters) });
const app = await openInvoices({ model: model.call });
const db = openInvoicesDatabase(app.database);
afterAll(() => db.close());

type Person = ReturnType<typeof app.person>;
async function waiting(who: Person): Promise<WaitingThing[]> {
  const [status, body] = await who.viaHub("agent/waiting");
  expect(status).toBe(200);
  return (body as WaitingThings).things;
}
const of = (things: WaitingThing[], kind: WaitingThing["kind"]) => things.filter((one) => one.kind === kind);
const sum = (things: WaitingThing[]) => things.reduce((all, { many }) => all + many, 0);
const openFindings = async (who: Person) => (await who.ask<FindingList>("findings")).findings.filter(({ closed }) => !closed);

async function everything() {
  const tables = await db.all<{ name: string }>("SELECT table_name AS name FROM information_schema.tables WHERE table_schema = current_schema() ORDER BY 1");
  expect(tables.map(({ name }) => name)).toContain("offices");
  return Promise.all(tables.map(({ name }) => db.one(`SELECT '${name}' AS name, count(*) AS rows, md5(COALESCE(string_agg(one::text, '|' ORDER BY one::text), '')) AS content FROM ${name} AS one`)));
}

test("asking opens no Office and writes nothing, for a new person, a guest and one who has an Office", async () => {
  const before = await everything();
  expect(await waiting(app.person("nowa"))).toEqual([]);
  expect(await waiting(app.person("gosia", "guest"))).toEqual([]);
  expect(await everything()).toEqual(before);

  const ola = app.person("ola");
  await ola.office();
  const opened = await everything();
  expect((await waiting(ola)).length).toBeGreaterThan(0);
  expect(await everything()).toEqual(opened);
});

test("every open Finding and every Invoice to check is counted once, and an Invoice with a Finding only as a Finding", async () => {
  const iga = app.person("iga");
  const { invoices } = await iga.list();
  const findings = await openFindings(iga);
  const things = await waiting(iga);
  expect(sum([...of(things, "blocking"), ...of(things, "finding")])).toBe(findings.length);
  const found = new Set(findings.flatMap((one) => one.invoices));
  const rest = invoices.filter(({ id, state }) => state === "to_check" && !found.has(id));
  expect(rest.length).toBeGreaterThan(0);
  expect(sum(of(things, "invoices"))).toBe(rest.length);
  const kinds = new Set(findings.filter(({ kind }) => ["duplicate", "sums", "tax_id"].includes(kind)).map(({ id }) => id));
  expect(sum(of(things, "blocking"))).toBe(kinds.size);
  const missing = findings.find(({ kind }) => kind === "missing");
  if (missing) expect(things.find(({ id }) => id === missing.id)).toMatchObject({ view: { finding: missing.id } });
});

test("two hundred Invoices to check make one row for a Company and a month, and many Findings of a month make one row", async () => {
  const ewa = app.person("ewa");
  const { companies } = await ewa.office();
  const company = companies[0]!;
  const before = of(await waiting(ewa), "invoices").find(({ view }) => view.company === company.id && view.month === "2026-11")!;
  const one = (await ewa.list({ company: company.id, month: "2026-11" })).invoices.find(({ direction, state }) => direction === "sales" && state === "to_check")!;
  await db.run(
    `INSERT INTO invoices SELECT (jsonb_populate_record(NULL::invoices, to_jsonb(one) || jsonb_build_object('id', gen_random_uuid(), 'number', 'X/' || n, 'source_key', 'X/' || n, 'state', 'to_check'))).*
     FROM invoices AS one, generate_series(1, 200) AS n WHERE one.id = $1`, [one.id]);
  const after = await waiting(ewa);
  const row = of(after, "invoices").find(({ id }) => id === before.id)!;
  // The copies have no lines, so each has a Finding about its sums.
  const blocking = of(after, "blocking").find(({ view }) => view.company === company.id && view.tab === "queue" && view.month === "2026-11")!;
  expect(blocking).toMatchObject({ company: company.name, many: 200, view: { company: company.id, month: "2026-11", tab: "queue" } });
  expect(row.many).toBe(before.many);

  await db.run("INSERT INTO invoice_lines SELECT (jsonb_populate_record(NULL::invoice_lines, to_jsonb(line) || jsonb_build_object('invoice_id', copy.id))).* FROM invoice_lines AS line, invoices AS copy WHERE line.invoice_id = $1 AND copy.owner = 'ewa' AND copy.number LIKE 'X/%'", [one.id]);
  const checked = await waiting(ewa);
  expect(of(checked, "invoices").find(({ id }) => id === before.id)).toMatchObject({ many: before.many + 200, title: `Faktury do sprawdzenia: ${before.many + 200}`, action: "Przejrzyj po kolei" });
  expect(checked.length).toBeLessThan(30);
});

test("a draft waits until it is sent, and takes the place of the Findings that it is about", async () => {
  const jan = app.person("jan");
  await jan.office();
  const before = await waiting(jan);
  const { artifact, message } = await jan.chat("Napisz do Northdesk");
  expect(message!.about.length).toBeGreaterThan(0);
  const things = await waiting(jan);
  expect(of(things, "message")).toMatchObject([{ id: artifact!.key, company: "Northdesk", detail: message!.subject, view: { message: artifact!.key, month: "2026-10" } }]);
  const findings = (all: WaitingThing[]) => sum([...of(all, "blocking"), ...of(all, "finding")]);
  expect(findings(things)).toBe(findings(before) - message!.about.length);

  await db.run("UPDATE messages SET sent_at = now() WHERE owner = 'jan'");
  expect(await waiting(jan)).toEqual(before);
});

test("an import without a Company waits by its name, more than three wait in one row, and it leaves with the choice", async () => {
  const ela = app.person("ela");
  await ela.office();
  const bakery = await Bun.file(new URL("../../../samples/cost-bakery.xml", import.meta.url)).text();
  const add = (at: number) => ela.add(`sowa-${at}.xml`, bakery.replace("OR/2026/12/308", `OR/${at}`).replace("Kwarcowa Piekarnia", "Pracownia Cicha Sowa").replace("0048757499", "0051203316"));
  for (const at of [1, 2, 3]) await add(at);
  await ela.settled();
  const imports = of(await waiting(ela), "import");
  expect(imports.map(({ detail, many }) => [detail, many])).toEqual([["OR/1 · sowa-1.xml", 1], ["OR/2 · sowa-2.xml", 1], ["OR/3 · sowa-3.xml", 1]]);
  expect(imports[0]!.view).toEqual({ import: imports[0]!.id });
  await add(4);
  await ela.settled();
  expect(of(await waiting(ela), "import")).toMatchObject([{ many: 4, view: { tab: "add" } }]);
  await ela.send(`imports/${imports[0]!.id}/company`, { side: "buyer", name: "Pracownia Cicha Sowa", taxId: "0051203316" });
  expect(of(await waiting(ela), "import")).toEqual([]);
});

test("a closed Finding and somebody else's Office do not wait", async () => {
  const [ula, ala] = [app.person("ula"), app.person("ala")];
  await ula.office();
  const [first] = await openFindings(ula);
  const before = await waiting(ula);
  await ula.send(`findings/${first!.id}/close`, { reason: "W porządku" });
  expect((await waiting(ula)).some(({ id }) => id === first!.id)).toBe(false);
  expect(await waiting(ula)).not.toEqual(before);
  expect(await waiting(ala)).toEqual([]);
  expect((await app.request("agent/waiting")).status).toBe(401);
});
