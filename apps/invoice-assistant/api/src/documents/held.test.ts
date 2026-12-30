import { expect, spyOn, test } from "bun:test";
import { type ModelCall, ModelFailure, ProviderFailure } from "agent-models";
import { pdfOf } from "../evals/paper.ts";
import { openInvoices } from "../testing/app.ts";
import { answerOf, paper } from "../testing/papers.ts";

spyOn(console, "error").mockImplementation(() => {});

let calls = 0;
let answering: () => unknown = () => answerOf(paper);
const model = (async ({ schema }) => {
  calls++;
  return { value: schema.parse(answering()), usage: { input: 0, output: 0 } };
}) as ModelCall;
const without = await openInvoices({ today: "2026-12-30" });
const withModel = await openInvoices({ today: "2026-12-30", model });
const xml = await Bun.file(new URL("../../../samples/cost-bakery.xml", import.meta.url)).text();

test("without a model a PDF waits with a message, other files go on, and it can be tried again or removed", async () => {
  const ola = without.person("ola");
  await ola.add("a.pdf", await pdfOf(paper));
  await ola.add("b.xml", xml);
  const [good, held] = await ola.settled();
  expect(good).toMatchObject({ name: "b.xml", state: "done" });
  expect(held).toMatchObject({ name: "a.pdf", state: "held", invoices: [], error: "PDF i zdjęcia czyta model, a ta aplikacja nie ma go teraz ustawionego. Plik czeka: gdy model będzie, spróbuj ponownie." });
  await ola.ask(`imports/${held!.id}/retry`, "POST");
  expect((await ola.settled())[1]).toEqual(held!);
  await ola.ask(`imports/${held!.id}`, "DELETE");
  expect(await ola.imports()).toHaveLength(1);
});

test("a model that does not answer uses up no try, however often it is asked", async () => {
  const jan = withModel.person("jan");
  answering = () => { throw new ProviderFailure("the limit of somebody@example.com"); };
  await jan.add("a.pdf", await pdfOf(paper));
  for (let time = 1; time <= 5; time++) {
    const [held] = await jan.settled();
    expect([calls, held!.state, held!.error]).toEqual([time, "held", "Model teraz nie odpowiada: mógł się skończyć limit albo nie ma połączenia. Plik czeka, spróbuj ponownie później."]);
    await jan.ask(`imports/${held!.id}/retry`, "POST");
  }
  await jan.settled();
  answering = () => answerOf(paper);
  await jan.add("the same.pdf", await pdfOf(paper));
  expect(await jan.settled()).toMatchObject([{ name: "a.pdf", state: "done", error: null }]);
});

test("an answer in a wrong format is asked for again, three times at most", async () => {
  const ewa = withModel.person("ewa");
  calls = 0;
  answering = () => { throw new ModelFailure("wrong format"); };
  await ewa.add("a.pdf", await pdfOf(paper));
  expect(await ewa.settled()).toMatchObject([{ state: "failed" }]);
  expect(calls).toBe(3);
});
