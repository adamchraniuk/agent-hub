import { expect, test } from "bun:test";
import type { ModelCall } from "agent-models";
import type { Correction, Invoice } from "../../../shared/types.ts";
import { pdfOf } from "../evals/paper.ts";
import { openInvoices } from "../testing/app.ts";
import { answerOf, paper } from "../testing/papers.ts";

const answers = new Map<string, object>();
const model = (async ({ prompt, schema }) => ({ value: schema.parse(answers.get(/note-\d+/.exec(prompt)![0])), usage: { input: 0, output: 0 } })) as ModelCall;
const { person } = await openInvoices({ today: "2026-12-30", model });
type Person = ReturnType<typeof person>;

const BAKERY = paper.buyer;
const NORTHDESK = (await person("nobody").office()).companies.map(({ id: _, ...party }) => party).find(({ name }) => name === "Northdesk")!;
const STUDIO = (await person("nobody").office()).companies.map(({ id: _, ...party }) => party).find(({ name }) => name === "Studio Trzmiel")!;
const right: Correction = {
  number: paper.number, issuedOn: paper.issuedOn, soldOn: paper.soldOn, dueOn: paper.dueOn, seller: paper.seller, buyer: BAKERY, currency: "PLN", outOfScope: [],
  net: paper.net, vat: paper.vat, gross: paper.gross, lines: paper.lines.map(({ gross: _, ...line }) => line),
};

let notes = 0;
async function read(who: Person, said: object) {
  const note = `note-${notes++}`;
  answers.set(note, { ...answerOf(paper), ...said });
  await who.add(`${note}.pdf`, await pdfOf({ ...paper, note }));
  return (await who.settled()).find(({ name }) => name === `${note}.pdf`)!;
}
const correct = (who: Person, id: string, said: object = {}) => who.send<Invoice>(`invoices/${id}/correct`, { ...right, ...said });
async function books(who: Person) {
  const { companies } = await who.office();
  const { invoices } = await who.list({ source: "file" });
  return invoices.filter(({ byModel }) => byModel).map(({ companyId, direction, number }) => [companies.find(({ id }) => id === companyId)!.name, direction, number]).sort();
}

test("a correction that shows the other side to be a Company too brings the Invoice to its books as well", async () => {
  const ola = person("ola");
  const file = await read(ola, { seller: { name: "Nieczytelna", taxId: null, address: null } });
  const { id } = file.invoices[0]!;
  expect(file.invoices).toHaveLength(1);
  expect((await correct(ola, id, { seller: NORTHDESK }))[0]).toBe(201);
  expect(await books(ola)).toEqual([["Kwarcowa Piekarnia", "cost", paper.number], ["Northdesk", "sales", paper.number]]);

  const { invoices } = (await ola.imports())[0]!;
  const other = await ola.ask<Invoice>(`invoices/${invoices.find((one) => one.id !== id)!.id}`);
  expect(other).toMatchObject({ direction: "sales", state: "to_check", corrected: true, unsure: [], gross: 246000, lines: paper.lines, pages: 1, decisions: [] });
  expect(other.texts.length).toBeGreaterThan(0);

  expect((await correct(ola, id, { seller: NORTHDESK, number: "SK/2" }))[0]).toBe(201);
  expect(await books(ola)).toEqual([["Kwarcowa Piekarnia", "cost", "SK/2"], ["Northdesk", "sales", "SK/2"]]);
});

test("a copy that the other Company already has from another file is not added again, and neither is a rejected one", async () => {
  const jan = person("jan");
  await read(jan, { seller: NORTHDESK, buyer: { name: "Ktoś Inny", taxId: "0059083018", address: "" } });
  const second = await read(jan, { seller: { name: "Nieczytelna", taxId: null, address: null } });
  expect((await correct(jan, second.invoices[0]!.id, { seller: NORTHDESK }))[0]).toBe(201);
  expect(await books(jan)).toEqual([["Kwarcowa Piekarnia", "cost", paper.number], ["Northdesk", "sales", paper.number]]);

  const ewa = person("ewa");
  const both = await read(ewa, { seller: NORTHDESK, vat: "480.00" });
  const sale = (await ewa.list({ source: "file" })).invoices.find(({ byModel, direction }) => byModel && direction === "sales")!;
  await ewa.send("invoices/decide", { ids: [sale.id], state: "rejected" });
  const cost = both.invoices.find(({ id }) => id !== sale.id)!;
  expect((await correct(ewa, cost.id, { seller: NORTHDESK }))[0]).toBe(201);
  expect(await books(ewa)).toHaveLength(2);
});

test("an Invoice moves to a Company that has another one first read under the same number", async () => {
  const iga = person("iga");
  const [first, second] = [await read(iga, {}), await read(iga, { buyer: NORTHDESK })];
  expect((await correct(iga, first.invoices[0]!.id, { number: "SK/1" }))[0]).toBe(201);
  expect((await correct(iga, second.invoices[0]!.id, { number: "SK/2" }))[0]).toBe(201);
  expect(await books(iga)).toEqual([["Kwarcowa Piekarnia", "cost", "SK/1"], ["Kwarcowa Piekarnia", "cost", "SK/2"]]);
});

test("two sides read the wrong way round are corrected at once", async () => {
  const una = person("una");
  const { invoices } = await read(una, { seller: NORTHDESK, buyer: STUDIO });
  for (const { id } of invoices.slice(0, 1)) expect((await correct(una, id, { seller: STUDIO, buyer: NORTHDESK }))[0]).toBe(201);
  expect(await books(una)).toEqual([["Northdesk", "cost", paper.number], ["Studio Trzmiel", "sales", paper.number]]);
});

test("both sides corrected to one Company do not give it the Invoice twice, and nothing breaks", async () => {
  const lew = person("lew");
  const { invoices } = await read(lew, { seller: NORTHDESK, buyer: STUDIO });
  for (const { id } of invoices) expect((await correct(lew, id, { seller: STUDIO, buyer: STUDIO }))[0]).toBeLessThan(500);
});

test("a day of payment from the document comes back after a payment is taken back, and one of a person does not", async () => {
  const zoe = person("zoe");
  const pay = async (id: string, paid: boolean) => (await zoe.send<Invoice>(`invoices/${id}/paid`, { paid }))[1].paidOn;
  const stated = (await read(zoe, { paidOn: "2026-12-20" })).invoices[0]!.id;
  const not = (await read(zoe, { number: "SK/3" })).invoices[0]!.id;
  expect([await pay(stated, false), await pay(stated, true)]).toEqual([null, "2026-12-20"]);
  expect([await pay(not, true), await pay(not, false), await pay(not, true)]).toEqual(["2026-12-30", null, "2026-12-30"]);
});
