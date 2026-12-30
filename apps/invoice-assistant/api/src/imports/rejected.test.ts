import { expect, test } from "bun:test";
import type { ModelCall } from "agent-models";
import type { Correction, Finding, Invoice } from "../../../shared/types.ts";
import { pdfOf } from "../evals/paper.ts";
import { openInvoices } from "../testing/app.ts";
import { answerOf, paper } from "../testing/papers.ts";

const answers = new Map<string, object>();
/** What it reads depends on the note in the document, so files may be read at the same time. */
const model = (async ({ prompt, schema }) => ({ value: schema.parse(answers.get(/note-\S+/.exec(prompt)![0])), usage: { input: 0, output: 0 } })) as ModelCall;
const one = await openInvoices({ today: "2026-12-30", model });
const two = await openInvoices({ today: "2026-12-30", model, database: one.database });
const { person } = one;
type Person = ReturnType<typeof person>;

const right = answerOf(paper);
const wrong = { ...right, vat: "400.00" };
let notes = 0;
async function sent(who: Person, said: object) {
  const note = `note-${notes++}`;
  answers.set(note, said);
  await who.add(`${note}.pdf`, await pdfOf({ ...paper, note }));
  return `${note}.pdf`;
}
async function added(who: Person, said: object) {
  const name = await sent(who, said);
  return (await who.settled()).find((file) => file.name === name)!;
}
const reject = (who: Person, id: string) => who.send("invoices/decide", { ids: [id], state: "rejected" });
const ours = async (who: Person) => (await who.list()).invoices.filter(({ number }) => number === paper.number).map(({ id, state, vat }) => ({ id, state, vat }));

const bakery = await Bun.file(new URL("../../../samples/cost-bakery.xml", import.meta.url)).text();

test("after a rejection the corrected Invoice with the same number comes in, and the rejected one is in no Finding", async () => {
  const ola = person("ola");
  const first = (await added(ola, wrong)).invoices[0]!.id;
  await reject(ola, first);
  const second = await added(ola, right);
  expect(second).toMatchObject({ state: "done", known: false, error: null });
  expect(await ours(ola)).toContainEqual({ id: second.invoices[0]!.id, state: "to_check", vat: 46000 });
  expect(await ours(ola)).toHaveLength(2);
  const about = (await ola.ask<{ findings: Finding[] }>("findings")).findings.filter(({ invoices }) => invoices.includes(first) || invoices.includes(second.invoices[0]!.id));
  expect(about.map(({ kind }) => kind)).toEqual(["unpaid"]);
});

test("the content of a rejected Invoice does not come back, also when a corrected one stands beside it", async () => {
  const jan = person("jan");
  const { id } = (await added(jan, wrong)).invoices[0]!;
  await reject(jan, id);
  expect(await added(jan, wrong)).toMatchObject({ state: "done", known: true, invoices: [{ id }] });
  const fixed = (await added(jan, right)).invoices[0]!.id;
  expect(await added(jan, wrong)).toMatchObject({ state: "done", known: true, invoices: [{ id }] });
  expect(await added(jan, right)).toMatchObject({ state: "done", known: true, invoices: [{ id: fixed }] });
  expect(await added(jan, { ...right, vat: "500.00" })).toMatchObject({ state: "failed" });
  expect(await ours(jan)).toHaveLength(2);
});

test("a rejected e-invoice comes back only when something in it was corrected, also when the amounts are the same", async () => {
  const iza = person("iza");
  const add = async (name: string, xml: string) => {
    await iza.add(name, xml);
    return (await iza.settled()).find((file) => file.name === name)!;
  };
  const { id } = (await add("a.xml", bakery)).invoices[0]!;
  await reject(iza, id);
  expect(await add("b.xml", `${bakery}\n`)).toMatchObject({ known: true, invoices: [{ id }] });
  const [, due] = /<Termin>([^<]+)/.exec(bakery)!;
  expect(await add("c.xml", bakery.replace(`<Termin>${due}`, "<Termin>2027-01-31"))).toMatchObject({ state: "done", known: false });
});

test("asking KSeF again brings no rejected Invoice back", async () => {
  const ewa = person("ewa");
  await ewa.ksef();
  const ids = (await ewa.settled()).flatMap(({ invoices }) => invoices.map(({ id }) => id));
  await ewa.send("invoices/decide", { ids, state: "rejected" });
  const before = await ewa.list();
  expect((await ewa.ksef()).fresh).toBe(0);
  await ewa.settled();
  expect(await ewa.list()).toEqual(before);
});

test("two programs that read the corrected Invoice at once add it once", async () => {
  const ada = person("ada");
  const { id } = (await added(ada, wrong)).invoices[0]!;
  await reject(ada, id);
  const there = two.person("ada");
  const names = await Promise.all([ada, there, ada, there].map((who) => sent(who, right)));
  const files = (await ada.settled()).filter(({ name }) => names.includes(name));
  expect(files.map(({ state, known }) => `${state} ${known}`).sort()).toEqual(["done false", "done true", "done true", "done true"]);
  expect((await ours(ada)).map(({ state }) => state).sort()).toEqual(["rejected", "to_check"]);
});

test("a misread number can be corrected to that of an Invoice that was rejected", async () => {
  const leo = person("leo");
  const known = (await added(leo, right)).invoices[0]!.id;
  const misread = (await added(leo, { ...right, number: "SK/12/2026/1" })).invoices[0]!.id;
  const correction: Correction = {
    number: paper.number, issuedOn: paper.issuedOn, soldOn: paper.soldOn!, dueOn: paper.dueOn, seller: paper.seller, buyer: paper.buyer, currency: "PLN", outOfScope: [],
    net: paper.net, vat: paper.vat, gross: paper.gross, lines: paper.lines.map(({ gross: _, ...line }) => line),
  };
  const correct = () => leo.send<Invoice>(`invoices/${misread}/correct`, correction);
  expect(await correct()).toMatchObject([409, { error: expect.stringContaining("Odrzuć jedną z nich.") }]);
  await reject(leo, known);
  expect(await correct()).toMatchObject([201, { number: paper.number, state: "to_check" }]);
});

test("a guest who signs in while a file is read gets the Invoice at the first try", async () => {
  const { promise: gate, resolve: go } = Promise.withResolvers<void>();
  const { promise: started, resolve: began } = Promise.withResolvers<void>();
  let reads = 0;
  const waiting = await openInvoices({ today: "2026-12-30", database: one.database, model: (async ({ schema }) => { reads++; began(); await gate; return { value: schema.parse(right), usage: { input: 0, output: 0 } }; }) as ModelCall });
  // The program without a gate must not take the job first.
  await one.stop();
  await two.stop();
  const same = waiting.person("gosc-2", "guest");
  await same.office();
  await same.add("a.pdf", await pdfOf(paper));
  await started;
  const ela = waiting.person("ela", "user", ["gosc-2"]);
  await ela.office();
  go();
  expect(await ela.settled()).toMatchObject([{ state: "done", known: false, invoices: [{ number: paper.number }] }]);
  expect(reads).toBe(1);
});
