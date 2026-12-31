import { afterAll, beforeAll, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type ModelCall, ModelFailure, ProviderFailure } from "agent-models";
import type { Batch } from "evals";
import { type EvalOptions, runEvaluation } from "evals/server";
import { NO_FILTERS, type Question, SYSTEM } from "../agent/question.ts";
import { GROUPS, type Message, MESSAGES } from "./messages.ts";
import { openOffice, OWNER } from "./office.ts";
import { understandingEval } from "./understanding.ts";

let root: string;
beforeAll(async () => { root = await mkdtemp(join(tmpdir(), "questions-")); });
afterAll(() => rm(root, { recursive: true }));

const ALL = GROUPS.flatMap((group) => MESSAGES[group]);
/** What a model says that takes the message in its first right reading. It gives no words to look for, so the program takes those of the message. */
function perfect({ means }: Message): Question {
  const [reading] = [means].flat();
  return { ...NO_FILTERS, ...Object.fromEntries(Object.entries(reading!).map(([name, value]) => [name, [value].flat()[0]])) } as Question;
}

async function measure(options: EvalOptions, change: (said: Question, message: Message) => void = () => {}) {
  const [lines, prompts]: [string[], string[]] = [[], []];
  const model: ModelCall = async ({ prompt, schema }) => {
    prompts.push(prompt);
    const message = ALL.find(({ text }) => prompt.endsWith(`<message>\n${text}\n</message>`))!;
    const said = perfect(message);
    change(said, message);
    return { value: schema.parse(said), usage: { input: 1, output: 1 } };
  };
  const code = await runEvaluation(understandingEval(() => ({ model, spec: "scripted:test" })), options, { root, log: (line) => lines.push(line), git: () => ({ commit: "abc", dirty: false }) });
  const said = lines.join("\n");
  const { scenarios } = (await Bun.file(`${/Saved as (.*)\.md/.exec(said)![1]}.json`).json()) as Batch;
  const marks = (id: string) => Object.fromEntries(Object.entries(scenarios[id]!.expectations).flatMap(([field, one]) => (one.passed < one.runs ? [[field, Object.keys(one.marks!).join()]] : [])));
  return { code, said, prompts, scenarios, marks };
}

test("the cases fit the data of the Office, and a third of each group is held out", async () => {
  const { db } = await openOffice();
  const invoices = await db.all<{ number: string; partner: string; state: string }>("SELECT number, state, CASE direction WHEN 'sales' THEN buyer->>'name' ELSE seller->>'name' END AS partner FROM invoices WHERE owner = $1", [OWNER]);
  await db.close();
  for (const { id, right, means } of ALL) {
    if (right) expect([id, invoices.some(({ number, state }) => state !== "rejected" && right.test(number))]).toEqual([id, true]);
    for (const { partner } of [means].flat()) for (const name of [partner ?? null].flat()) if (name) expect(invoices.map((one) => one.partner)).toContain(name);
  }
  expect(new Set(ALL.map(({ id }) => id)).size).toBe(ALL.length);
  expect(Object.fromEntries(GROUPS.map((group) => [group, [MESSAGES[group].length, MESSAGES[group].filter(({ heldOut }) => heldOut).length]]))).toEqual({
    intents: [27, 9], names: [12, 4], months: [12, 4], "follow-ups": [12, 4], pairs: [12, 4], strangers: [6, 2], contents: [32, 10], "nothing-there": [8, 3],
  });
});

test("no case is an example from the instructions of the model", () => {
  const fold = (text: string) => text.toLowerCase().replaceAll("ł", "l").normalize("NFKD").replace(/\p{M}|[^\p{L}\p{N} ]/gu, "").trim();
  const examples = [...SYSTEM.matchAll(/"([^"]+)"/g)].map(([, example]) => fold(example!)).filter((example) => example.includes(" "));
  expect(examples.length).toBeGreaterThan(10);
  for (const { text } of ALL) for (const example of examples) expect(fold(text)).not.toContain(example);
});

test("a model that understands all passes, in one call for each message, with the books of the app", async () => {
  const { code, said, prompts, scenarios } = await measure({});
  expect(code).toBe(0);
  expect(said).toStartWith("Understanding of questions: 81 of 121 cases, repeat 1. At most 81 calls of a model.");
  expect(prompts.length).toBe(81);
  expect(said).toContain("**Intent, company and month all right: 81/81**");
  expect(Object.values(scenarios).flatMap(({ expectations }) => Object.entries(expectations).filter(([id, { passed }]) => !passed && id !== "place" && id !== "absence"))).toEqual([]);
  expect(prompts[0]).toContain("<today>\n2026-11-20\n</today>");
  expect(prompts[0]).toContain("Czyste Kąty Sp. z o.o.");
  expect(prompts.find((prompt) => prompt.includes("za dlugie, krocej"))).toContain('"wants":"message"');
});

test("the held-out ones are asked only alone", async () => {
  const { prompts } = await measure({ "held-out": true });
  expect(prompts.length).toBe(40);
});

test("a wrong main field fails the message, another one only shows, and a field without effect is not judged", async () => {
  const { said, scenarios, marks } = await measure({ group: "months" }, (said, { id }) => {
    if (id === "previous-month") said.month = "2026-09";
    if (id === "digits-dot") { said.month = null; said.finding = "sums"; }
    if (id === "short-year") said.category = "fuel";
    if (id === "from-to") said.by = null;
  });
  expect(marks("previous-month")).toEqual({ month: "wrong" });
  expect(marks("digits-dot")).toEqual({ month: "missing" });
  expect(marks("short-year")).toEqual({ category: "too much" });
  expect(marks("from-to")).toEqual({ by: "missing" });
  expect(scenarios["from-to"]!.passed).toBe(1);
  expect(said).toContain("**Intent, company and month all right: 6/8**");
  expect(said).toContain("| koszty studia z poprzedniego miesiaca | month | 1/1 | 2026-09 instead of 2026-10 |");
});

test("the program's own corrections count: a name written in another way is right, and one that the Office does not have is unknown", async () => {
  const { marks } = await measure({ case: "findings-wrong,wholesaler,tax-number-question" }, (said, { id }) => {
    if (id === "findings-wrong") said.company = "studio trzmiel";
    if (id === "wholesaler") { said.company = "Hurtownia Bocian"; said.wants = "invoices"; }
    if (id === "tax-number-question") said.wants = "invoices";
  });
  expect([marks("findings-wrong"), marks("wholesaler"), marks("tax-number-question")]).toEqual([{}, {}, {}]);
});

test("the search uses the words of the model, and only when the program would search", async () => {
  const { said, marks, scenarios } = await measure({ case: "cleaning-remarks,gel-pens,insurance,paper-discount,monitor-return" }, (said, { id }) => {
    if (id === "cleaning-remarks") said.search = [["sprzątanie", "sprzątania"], ["uwagi"]];
    if (id === "gel-pens") said.wants = "invoices";
    if (id === "insurance") said.search = [["ubezpieczenie", "ubezpieczenia"], ["polisa"]];
    if (id === "paper-discount") said.search = [["papier", "papieru"]];
    if (id === "monitor-return") said.search = [["zwrot", "zwroty"], ["monitor", "monitory"]];
  });
  const mark = (id: string, check: string) => Object.keys(scenarios[id]!.expectations[check]!.marks!).join();
  expect(mark("cleaning-remarks", "place")).toBe("place 1");
  expect(marks("gel-pens")).toEqual({ wants: "wrong", place: "not searched" });
  expect(mark("insurance", "absence")).toBe("nothing found");
  expect(mark("monitor-return", "absence")).toBe("passages to refuse");
  expect(marks("paper-discount")).toEqual({ absence: "other words" });
  expect(said).toContain("Nothing was found for 1, and for 1 the next step gets Passages that it has to refuse.");
});

test("without an answer a message is not measured; an answer in no agreed form is a mistake", async () => {
  const away = await measure({ case: "shorter" }, () => { throw new ProviderFailure("The limit is used up"); });
  expect(away.scenarios.shorter).toMatchObject({ runs: 0, notRun: 1 });
  const strange = await measure({ case: "shorter" }, () => { throw new ModelFailure("wrong format"); });
  expect(strange.scenarios.shorter).toMatchObject({ runs: 1, passed: 0, notRun: 0 });
  expect(strange.marks("shorter")).toMatchObject({ wants: "no answer", company: "no answer", month: "no answer" });
});
