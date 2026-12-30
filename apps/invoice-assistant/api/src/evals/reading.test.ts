import { afterAll, beforeAll, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type ModelCall, ModelFailure, ProviderFailure } from "agent-models";
import type { Batch } from "evals";
import { type EvalOptions, runEvaluation } from "evals/server";
import type { Form } from "../documents/read.ts";
import { answerOf } from "../testing/papers.ts";
import { FILES } from "./files.ts";
import { readingEval } from "./reading.ts";

let root: string;
beforeAll(async () => { root = await mkdtemp(join(tmpdir(), "reading-")); });
afterAll(() => rm(root, { recursive: true }));

/** A model that reads everything right, but for what the test changes. It knows a file by the seller's tax number. */
async function measure(options: EvalOptions, change: (said: Form) => void = () => {}) {
  const lines: string[] = [];
  let calls = 0;
  const model: ModelCall = async ({ prompt, schema }) => {
    calls++;
    const file = FILES.find(({ kind, paper }) => kind === "text" && prompt.replaceAll("-", "").includes(paper.seller.taxId))!;
    const said = structuredClone(answerOf(file.paper)) as Form;
    if (file.outOfScope.includes("correction")) said.kind = "correction";
    change(said);
    return { value: schema.parse(said), usage: { input: 1, output: 1 } };
  };
  const code = await runEvaluation(readingEval(() => ({ model, spec: "scripted:test" })), options, { root, log: (line) => lines.push(line), git: () => ({ commit: "abc", dirty: false }) });
  const { scenarios } = (await Bun.file(/Saved as (.*)\.md/.exec(lines.join("\n"))![1]! + ".json").json()) as Batch;
  const marks = (id: string) => Object.fromEntries(Object.entries(scenarios[id]!.expectations).flatMap(([field, one]) => (one.passed < one.runs ? [[field, Object.keys(one.marks!).join()]] : [])));
  return { code, calls, said: lines.join("\n"), scenarios, marks };
}
/** In złoty, with four lines, and its sums agree. */
const ONE = "02-text";

test("a model that reads all right gets all right, also for a wrong sum, a correction and another currency", async () => {
  const { code, calls, said, scenarios, marks } = await measure({ group: "text" });
  expect(code).toBe(0);
  expect(calls).toBe(20);
  expect(said).toStartWith("Reading of documents: 20 of 50 cases, repeat 1. At most 20 calls of a model.");
  expect(Object.keys(scenarios).flatMap((id) => Object.keys(marks(id)))).toEqual([]);
  expect(said).toContain("| **all** | 380/380 | 380/380 |");
  expect(said).toContain("**Silently wrong values: 0**");
});

test("a value that the program doubts is not silent, and one that nothing doubts is", async () => {
  const { said, scenarios, marks } = await measure({ case: ONE }, (read) => {
    read.gross = (Number(read.gross) + 100).toFixed(2);
    read.seller.taxId = "0000000001";
    read.seller.address = "ul. Inna 1, 00-001 Warszawa";
    read.issuedOn = null;
    read.dueOn = "2026-01-01";
    read.lines[0]!.quantity = "777";
  });
  expect(marks(ONE)).toEqual({ gross: "wrong but shown", sellerTaxId: "wrong but shown", sellerAddress: "silently wrong", issuedOn: "empty", dueOn: "silently wrong", linePrices: "silently wrong" });
  expect(scenarios[ONE]!.passed).toBe(0);
  expect(said).toContain("**Silently wrong values: 3**, of them in amounts, tax numbers and invoice numbers: 1.");
  expect(said).toContain("777 instead of");
});

test("a wrong tax number with a right check digit is silent for the seller, and marked for a Company found by its name", async () => {
  const other = "0051282505";
  expect((await measure({ case: ONE }, (read) => { read.seller.taxId = other; })).marks(ONE)).toEqual({ sellerTaxId: "silently wrong" });
  expect((await measure({ case: ONE }, (read) => { read.buyer.taxId = other; })).marks(ONE)).toEqual({ buyerTaxId: "wrong but shown" });
});

test("an amount of a line is shown by the sums that do not agree, but not when the line and the total are wrong together", async () => {
  const more = (value: string | null) => (Number(value) + 50).toFixed(2);
  expect((await measure({ case: ONE }, ({ lines: [line] }) => { line!.vat = more(line!.vat); })).marks(ONE)).toEqual({ lineAmounts: "wrong but shown" });
  expect((await measure({ case: ONE }, ({ lines: [line] }) => { line!.vat = (Number(line!.vat) + 0.01).toFixed(2); })).marks(ONE)).toEqual({ lineAmounts: "silently wrong" });
  expect((await measure({ case: ONE }, (read) => { for (const one of [read, read.lines[0]!]) { one.net = more(one.net); } })).marks(ONE)).toEqual({ net: "wrong but shown", lineAmounts: "wrong but shown" });
});

test("a currency that was missed is silent, because the Invoice then counts in the sums", async () => {
  const euro = "08-text";
  expect((await measure({ case: euro }, (read) => { read.currency = "PLN"; })).marks(euro)).toEqual({ currency: "silently wrong", outOfScope: "silently wrong" });
});

test("without an answer of the model a file is not measured; a refused one is empty, not wrong", async () => {
  const away = await measure({ case: `${ONE},01-text` }, () => { throw new ProviderFailure("The limit is used up"); });
  expect(away.scenarios[ONE]).toMatchObject({ runs: 0, passed: 0, notRun: 1, expectations: {} });
  expect(away.code).toBe(0);
  for (const change of [(read: Form) => { read.kind = "other"; }, () => { throw new ModelFailure("wrong format"); }]) {
    const { scenarios, marks } = await measure({ case: ONE }, change);
    expect(scenarios[ONE]).toMatchObject({ runs: 1, passed: 1, notRun: 0 });
    expect(new Set(Object.values(marks(ONE)))).toEqual(new Set(["empty"]));
  }
});
