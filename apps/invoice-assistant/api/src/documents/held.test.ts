import { expect, spyOn, test } from "bun:test";
import { type ModelCall, ModelFailure, ProviderFailure } from "agent-models";
import { pdfOf } from "../evals/paper.ts";
import { openInvoicesDatabase } from "../core/database.ts";
import { AT_ONCE, GUEST_READS, GUESTS, MODEL_READS } from "../imports/worker.ts";
import { openInvoices } from "../testing/app.ts";
import { answerOf, paper } from "../testing/papers.ts";

spyOn(console, "error").mockImplementation(() => {});

let calls = 0;
let answering: () => unknown = () => answerOf(paper);
let waiting = async (_prompt: string) => {};
const model = (async ({ schema, prompt }) => {
  calls++;
  await waiting(prompt);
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

test("after the last reading of the day a PDF waits, also after the data are restored, and other files go on", async () => {
  const iza = withModel.person("iza");
  answering = () => answerOf(paper);
  await iza.add("a.pdf", await pdfOf(paper));
  expect(await iza.settled()).toMatchObject([{ state: "done" }]);
  const db = openInvoicesDatabase(withModel.database);
  try {
    expect(await db.run("UPDATE model_reads SET reads = $1 WHERE owner = 'iza' AND reads = 1", [MODEL_READS])).toBe(1);
    await iza.ask("office/restore", "POST");
    calls = 0;
    await iza.add("b.pdf", await pdfOf(paper));
    await iza.add("b.xml", xml);
    const [file, held] = await iza.settled();
    expect([file, held]).toMatchObject([{ name: "b.xml", state: "done" }, { name: "b.pdf", state: "held", error: `Dzisiaj model przeczytał już ${MODEL_READS} Twoich dokumentów, więcej się nie da. Plik czeka: spróbuj ponownie jutro.` }]);
    expect(calls).toBe(0);
    await db.run("UPDATE model_reads SET day = day - 1 WHERE owner = 'iza'");
    await iza.ask(`imports/${held!.id}/retry`, "POST");
    expect((await iza.settled())[1]).toMatchObject({ name: "b.pdf", state: "done" });
  } finally {
    await db.close();
  }
});

test("guests share the readings of a day, so a new session gives no new ones, and an account is not stopped by them", async () => {
  answering = () => answerOf(paper);
  const first = withModel.person("g-1", "guest");
  await first.add("a.pdf", await pdfOf(paper));
  expect(await first.settled()).toMatchObject([{ state: "done" }]);
  const db = openInvoicesDatabase(withModel.database);
  try {
    expect(await db.run("UPDATE model_reads SET reads = $1 WHERE owner = $2 AND reads = 1", [GUEST_READS, GUESTS])).toBe(1);
    const next = withModel.person("g-2", "guest");
    await next.add("a.pdf", await pdfOf(paper));
    const [held] = await next.settled();
    expect(held).toMatchObject({ state: "held", error: "Dzisiaj model przeczytał już tyle dokumentów gości, ile może. Plik czeka: zaloguj się albo spróbuj ponownie jutro." });
    const account = withModel.person("konto-g", "user", ["g-2"]);
    await account.ask(`imports/${held!.id}/retry`, "POST");
    expect(await account.settled()).toMatchObject([{ state: "done" }]);
  } finally {
    await db.close();
  }
});

test("a person with one file does not wait for all the files of another one", async () => {
  const [zoe, max] = [withModel.person("zoe"), withModel.person("max")];
  answering = () => answerOf(paper);
  const order: string[] = [];
  const reading: (() => void)[] = [];
  let isOpen = false;
  waiting = async (prompt) => {
    order.push(/of-(\w+)/.exec(prompt)![1]!);
    if (!isOpen) await new Promise<void>((done) => reading.push(done));
  };
  const until = async (is: () => boolean) => {
    for (const end = Date.now() + 15_000; !is(); await Bun.sleep(5)) if (Date.now() > end) throw new Error(`Still waiting: ${order}`);
  };
  const files = AT_ONCE.model + 3;
  try {
    for (let at = 0; at < files; at++) await zoe.add(`${at}.pdf`, await pdfOf({ ...paper, number: `Z/${at}`, note: "of-zoe" }));
    await until(() => reading.length === AT_ONCE.model);
    await max.add("max.pdf", await pdfOf({ ...paper, note: "of-max" }));
    // Files taken at the same time come to the model in any order, because each is opened first. So only one place gets free.
    reading.shift()!();
    await until(() => order.length > AT_ONCE.model);
    expect(order).toEqual([...Array.from({ length: AT_ONCE.model }, () => "zoe"), "max"]);
  } finally {
    isOpen = true;
    for (const go of reading) go();
    await Promise.all([zoe.settled(), max.settled()]);
    waiting = async () => {};
  }
  expect(order).toHaveLength(files + 1);
});
