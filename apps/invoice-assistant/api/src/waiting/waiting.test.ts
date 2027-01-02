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

test("the matters are those of the queue: each Finding without an Invoice and each Invoice once, and only a decision changes their number", async () => {
  const ula = app.person("ula-matters");
  const { companies } = await ula.office();
  const matters = async () => ((await ula.viaHub("agent/waiting"))[1] as WaitingThings).matters;
  const { invoices } = await ula.list();
  const findings = await openFindings(ula);
  const keys = new Set([...findings.flatMap(({ id, invoices }) => (invoices.length ? invoices : [id])), ...invoices.flatMap(({ id, state }) => (state === "to_check" ? [id] : []))]);
  const before = await matters();
  expect(before).toBe(keys.size);
  const things = await waiting(ula);
  expect(new Set(things.flatMap(({ matters }) => matters ?? []))).toEqual(keys);
  for (const query of ["", `?company=${companies[0]!.id}`, "?month=2026-10"]) expect((await ula.ask<FindingList>(`findings${query}`)).matters).toBe(before);
  await ula.chat("Napisz do Northdesk");
  expect(await matters()).toBe(before);
  const drafts = of(await waiting(ula), "message");
  expect(drafts.map(({ matters }) => matters)).toEqual([undefined]);
  const missing = findings.find(({ invoices }) => !invoices.length)!;
  await ula.send(`findings/${missing.id}/close`, { reason: "W porządku" });
  expect(await matters()).toBe(before - 1);
});

test("two hundred Invoices to check make one row for a Company and a month, and many Findings of a month stay apart but are alike", async () => {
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
  const sums = of(after, "blocking").filter(({ alike }) => alike!.key === `sums ${company.id} 2026-11`);
  expect(sums.length).toBeGreaterThanOrEqual(200);
  expect(new Set(sums.map(({ id }) => id)).size).toBe(sums.length);
  expect(sums[0]).toMatchObject({ company: company.name, many: 1, alike: { title: "Kwoty się nie zgadzają", detail: "listopad 2026", view: { company: company.id, month: "2026-11", tab: "queue" } } });
  for (const { id, alike } of sums) expect(alike!.view.finding).toBe(id);
  const began = performance.now();
  const size = JSON.stringify(await waiting(ewa)).length;
  const ms = performance.now() - began;
  console.log(`${sums.length} alike Findings: ${Math.round(size / 1000)} kB in ${Math.round(ms)} ms`);
  expect(size).toBeLessThan(300_000);
  expect(ms).toBeLessThan(1500);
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
  const after = await waiting(jan);
  expect(after.map(({ answer: _, ...thing }) => thing)).toEqual(before);
  expect(after.filter(({ answer }) => answer)).toHaveLength(message!.about.length);
});

test("a Finding named in a sent message waits for the Company for seven days of the Polish calendar, and one that it does not name waits for the person", async () => {
  const ida = app.person("ida");
  await ida.office();
  const { message } = await ida.chat("Napisz do Northdesk");
  const sent = (at: string) => db.run("UPDATE messages SET sent_at = $1 WHERE owner = 'ida'", [at]);
  const asked = async () => (await waiting(ida)).flatMap(({ id, answer }) => (answer ? [{ id, ...answer }] : []));
  try {
    // Half past midnight in Poland, and then the clocks go forward.
    for (const [at, last, back] of [["2026-12-20T23:30:00.000Z", "2026-12-27", "2026-12-28"], ["2027-03-25T23:30:00.000Z", "2027-04-01", "2027-04-02"]] as const) {
      await sent(at);
      app.setToday(last);
      const now = await asked();
      expect(now).toHaveLength(message!.about.length);
      for (const one of now) expect(one).toMatchObject({ asked: at, until: back });
      app.setToday(back);
      expect(await asked()).toEqual([]);
    }
    app.setToday("2027-03-27");
    await db.run("UPDATE messages SET about = '[]' WHERE owner = 'ida'");
    expect(await asked()).toEqual([]);
  } finally {
    app.setToday("2026-11-20");
  }
});

test("the hub closes a Finding with a reason and takes it back, and one that stops an approval has no ready reason", async () => {
  const [ada, obca] = [app.person("ada"), app.person("obca")];
  await Promise.all([ada.office(), obca.office()]);
  const things = await waiting(ada);
  for (const thing of things) expect(!!thing.fine).toBe(thing.kind === "blocking" || thing.kind === "finding");
  for (const { fine } of of(things, "blocking")) expect(fine).toEqual({ reasons: [] });
  const missing = of(things, "finding").find(({ alike }) => alike!.title === "Brak faktury")!;
  const [reason] = missing.fine!.reasons;
  expect(reason).toBe("W tym miesiącu nie było faktury");
  const path = `agent/waiting/${missing.id}`;
  const closed = async () => (await ada.ask<FindingList>("findings")).findings.find(({ id }) => id === missing.id)!.closed;

  expect((await obca.viaHub(path, { fine: reason }))[0]).toBe(404);
  for (const wrong of [{}, { fine: " " }, { fine: "x".repeat(501) }, { fine: reason, more: 1 }]) expect((await ada.viaHub(path, wrong))[0]).toBe(400);
  expect(await closed()).toBeNull();
  expect(await ada.viaHub(path, { fine: ` ${reason} ` })).toEqual([200, {}]);
  expect(await closed()).toMatchObject({ reason });
  expect((await waiting(ada)).some(({ id }) => id === missing.id)).toBe(false);
  expect((await ada.viaHub(path, { fine: null }))[0]).toBe(200);
  expect(await closed()).toBeNull();
  expect((await waiting(ada)).some(({ id }) => id === missing.id)).toBe(true);
  expect((await ada.viaHub("agent/waiting/not-there", { fine: reason }))[0]).toBe(404);
  expect((await app.request(path, { "content-type": "application/json" }, "POST", JSON.stringify({ fine: reason }))).status).toBe(401);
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
