import { expect, test } from "bun:test";
import type { ModelCall } from "agent-models";
import type { Invoice, Made, MonthReport } from "../../../shared/types.ts";
import { pdfOf } from "../evals/paper.ts";
import { openInvoices } from "../testing/app.ts";
import { answerOf, paper } from "../testing/papers.ts";

const october = { ...paper, issuedOn: "2026-10-28", soldOn: "2026-10-28", dueOn: "2026-12-24" };
/** What the model finds in a PDF. */
let reading: object = {};
const model = (async ({ schema }) => ({ value: schema.parse(reading), usage: { input: 0, output: 0 } })) as ModelCall;
const { person, setToday } = await openInvoices({ today: "2026-11-20", model });
type Person = ReturnType<typeof person>;
const [NORTHDESK, BAKERY, STUDIO] = [0, 1, 2];

const companyOf = async (who: Person, at: number) => (await who.office()).companies[at]!.id;
const report = async (who: Person, at: number, month = "2026-10") => who.ask<Made<MonthReport>>(`reports?company=${await companyOf(who, at)}&month=${month}`);

test("a report has the sales and the costs of a Company in a month, by category and by VAT rate, and what the rates leave open", async () => {
  const ola = person("ola");
  const { name, content } = await report(ola, BAKERY);
  expect(name).toBe("Kwarcowa Piekarnia: raport za październik 2026");
  expect(content).toMatchObject({
    company: "Kwarcowa Piekarnia", month: "2026-10", waiting: 0, uncounted: 1,
    totals: [{ direction: "sales", net: 1583600, vat: 79180, gross: 1662780, invoices: 2 }, { direction: "cost", net: 730577, vat: 105220, gross: 835797, invoices: 5 }],
  });
  expect(content.categories.map(({ name, gross, invoices }) => [name.pl, name.en, gross, invoices])).toEqual([
    ["Towary i materiały", "Goods and materials", 367316, 2], ["Energia i media", "Energy and utilities", 342014, 1], ["Paliwo", "Fuel", 63827, 1], ["Odpady i czystość", "Waste and cleaning", 62640, 1],
  ]);
  // The supplier of boxes swapped two digits in VAT, so its lines give 90 zł more than its sums.
  expect(content.rates.map(({ direction, name, net, vat }) => [direction, name.pl, net, vat])).toEqual([
    ["sales", "5%", 1583600, 79180],
    ["cost", "23%", 421952, 97049], ["cost", "8%", 58000, 4640], ["cost", "5%", 250625, 12531], ["cost", "Różnica: kwoty na fakturach a pozycje", 0, -9000],
  ]);
});

test("a report names every Invoice, with the rejected one outside the sums, and the open Findings without the closed ones", async () => {
  const eva = person("eva");
  const { content } = await report(eva, BAKERY);
  expect(content.invoices).toHaveLength(8);
  expect(content.invoices.filter(({ counted }) => !counted)).toMatchObject([{ number: "SP/10/2026/9", partner: "Serwis Pieców Żuraw", about: { pl: "Odrzucona", en: "Rejected" } }]);
  expect(content.findings).toMatchObject([
    { said: { pl: { title: "Opakowania Szary Zając Sp. z o.o.", tag: "Kwoty się nie zgadzają" }, en: { tag: "Sums disagree" } }, invoice: content.invoices.find(({ number }) => number === "OZ/10/2026/56")!.id },
    { said: { pl: { title: "Telekom Świerszcz Sp. z o.o.", tag: "Brak faktury" } } },
  ]);
  const { findings } = await eva.ask<{ findings: { id: string; kind: string }[] }>("findings?month=2026-10");
  await eva.send(`findings/${findings.find(({ kind }) => kind === "missing")!.id}/close`, { reason: "Umowa wygasła" });
  expect((await report(eva, BAKERY)).content.findings).toHaveLength(1);
});

test("a report is the same until something in its month changes, whatever the language", async () => {
  const jan = person("jan");
  const before = await report(jan, NORTHDESK);
  const id = await companyOf(jan, NORTHDESK);
  const english = await jan.ask<Made<MonthReport>>(`reports?company=${id}&month=2026-10`, "GET", undefined, { "accept-language": "en" });
  expect([english.content, english.name]).toEqual([before.content, "Northdesk: report for October 2026"]);
  await report(jan, STUDIO);
  expect(await report(jan, NORTHDESK)).toEqual(before);
  const waiting = (await jan.list({ company: id, month: "2026-10" })).invoices.find(({ state, attention }) => state === "to_check" && !attention.length)!;
  await jan.send("invoices/decide", { ids: [waiting.id], state: "rejected" });
  const after = await report(jan, NORTHDESK);
  expect(after.key).toBe(before.key);
  expect(after.content.uncounted).toBe(before.content.uncounted + 1);
});

test("the key of a report stays after a restore on another day and after the Office moves to an account, and another Office has other keys", async () => {
  const guest = person("gosc-1", "guest");
  const { key } = await report(guest, BAKERY);
  setToday("2026-12-05");
  await guest.ask("office/restore", "POST");
  expect((await report(guest, BAKERY)).key).toBe(key);
  expect((await report(person("hela", "user", ["gosc-1"]), BAKERY)).key).toBe(key);
  expect((await report(guest, BAKERY)).key).not.toBe(key);
  setToday("2026-11-20");
});

test("nobody gets a report of somebody else's Company, and a month without Invoices has none", async () => {
  const [ola, basia] = [person("ola"), person("basia")];
  const id = await companyOf(ola, BAKERY);
  await basia.office();
  expect(await basia.status(`reports?company=${id}&month=2026-10`)).toBe(404);
  expect(await ola.status(`reports?company=${id}&month=2024-01`)).toBe(404);
  expect(await ola.status(`reports?company=${id}`)).toBe(400);
});

test("an Invoice with a value that was not read is in the report without that value, and in no sum until a person fills it in", async () => {
  const rita = person("rita");
  const before = await report(rita, BAKERY);
  reading = { ...answerOf(october), gross: null, number: null };
  await rita.add("skrzynki.pdf", await pdfOf(october));
  await rita.settled();
  const { content } = await report(rita, BAKERY);
  expect([before.content.waiting, content.waiting, content.undated, content.uncounted]).toEqual([0, 1, 0, 1]);
  expect([content.totals, content.rates, content.categories]).toEqual([before.content.totals, before.content.rates, before.content.categories]);
  expect(content.invoices[0]).toMatchObject({ number: "", partner: "Stolarnia Bury Kos", gross: null, counted: false, about: { pl: expect.stringMatching(/^Do sprawdzenia · nie odczytano: .*brutto/), en: expect.stringMatching(/^To check · not read: .*gross/) } });
});

test("an Invoice without a read date may be of any month, so each report says that it waits, and the day of import is not its date", async () => {
  const nela = person("nela");
  reading = { ...answerOf(october), issuedOn: null };
  await nela.add("skrzynki.pdf", await pdfOf(october));
  await nela.settled();
  for (const month of ["2026-09", "2026-10"]) {
    const { content } = await report(nela, BAKERY, month);
    expect([content.waiting, content.undated]).toEqual([1, 1]);
    expect(content.invoices.find(({ number }) => number === "SK/12/2026/7")).toMatchObject({ issuedOn: null, counted: false });
  }
  const id = await companyOf(nela, BAKERY);
  expect(await nela.status(`reports?company=${id}&month=2024-01`)).toBe(404);
});

test("the list and the report leave the same Invoices out of their sums and say how many wait, until a person fills them in", async () => {
  const zoja = person("zoja");
  const company = await companyOf(zoja, BAKERY);
  const inMonth = (month: string) => zoja.list({ company, month });
  const before = await inMonth("2026-10");
  expect(before).toMatchObject({ waiting: 0, undated: 0 });
  reading = { ...answerOf(october), gross: null };
  await zoja.add("a.pdf", await pdfOf(october));
  await zoja.settled();
  reading = { ...answerOf(october), number: "SK/12/2026/8", issuedOn: null };
  await zoja.add("b.pdf", await pdfOf({ ...october, number: "SK/12/2026/8" }));
  await zoja.settled();

  const list = await inMonth("2026-10");
  expect(list).toMatchObject({ sums: before.sums, waiting: 2, undated: 1 });
  expect(list.invoices).toHaveLength(before.invoices.length + 1);
  expect((await report(zoja, BAKERY)).content).toMatchObject({ waiting: 2, undated: 1, totals: [before.sums.sales, before.sums.cost] });
  expect(await inMonth("2026-09")).toMatchObject({ waiting: 1, undated: 1 });
  const imported = await inMonth("2026-11");
  expect([imported.undated, imported.invoices.filter(({ unsure }) => unsure.length)]).toEqual([1, []]);
  const all = await zoja.list({ company });
  expect(all).toMatchObject({ waiting: 2, undated: 0 });
  expect(all.invoices.filter(({ unsure }) => unsure.length)).toHaveLength(2);
  expect(await zoja.list({ company, state: "approved" })).toMatchObject({ waiting: 0 });
  expect(await zoja.list({ company, source: "ksef" })).toMatchObject({ waiting: 0 });

  const { id } = list.invoices.find(({ unsure }) => unsure.length)!;
  const { number, soldOn, dueOn, seller, buyer, currency, lines, net, vat } = await zoja.ask<Invoice>(`invoices/${id}`);
  await zoja.send(`invoices/${id}/correct`, { number, issuedOn: "2026-10-28", soldOn, dueOn, seller, buyer, currency, outOfScope: [], net, vat, gross: 246000, lines: lines.map(({ gross: _, ...line }) => line) });
  const after = await inMonth("2026-10");
  expect(after).toMatchObject({ waiting: 1, undated: 1 });
  expect(after.sums.cost.gross).toBe(before.sums.cost.gross + 246000);
});
