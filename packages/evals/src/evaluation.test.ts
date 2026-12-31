import { afterEach, beforeEach, expect, test } from "bun:test";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type EvalCase, type EvalOptions, type Evaluation, NotRun, runEvaluation } from "./server";
import type { Batch } from "./types";

let root: string;
let lines: string[];
let played: string[];
let answers: Record<string, "good" | "bad" | "away" | "bug">;
let clock: number;
beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), "evals-"));
  [lines, played, answers, clock] = [[], [], {}, Date.parse("2026-11-20T10:00:00Z")];
});
afterEach(() => rm(root, { recursive: true }));

const one = (id: string, group: string, more: Partial<EvalCase> = {}): EvalCase => ({ id, group, title: `About ${id}`, content: id, ...more });
const evaluation: Evaluation = {
  name: "asking", title: "Asking", command: "bun run eval:asking", today: ["2026-11-20"], promptHash: "prompt-a",
  cases: [one("a", "dates"), one("b", "dates"), one("c", "names"), one("d", "names", { heldOut: true })],
  calls: () => 2,
  open: async () => {
    lines.push("opened");
    return {
      model: "scripted:test",
      play: async ({ id }) => {
        played.push(id);
        const answer = answers[id] ?? "good";
        if (answer === "away") throw new NotRun("The limit is used up");
        if (answer === "bug") throw new TypeError("undefined is not a function");
        return { passed: answer === "good", checks: [{ id: "month", expected: "the month", pass: answer === "good", actual: "October" }], detail: { said: "big and raw" } };
      },
    };
  },
  summary: (batch, baseline) => `Now ${Object.keys(batch.scenarios).length}, before ${baseline ? Object.keys(baseline.scenarios).length : "nothing"}.`,
};
const run = (options: EvalOptions = {}, git = { commit: "abc", dirty: false }) =>
  runEvaluation(evaluation, options, { root, log: (line) => lines.push(line), now: () => new Date((clock += 1000)), git: () => git });
const said = () => lines.join("\n");
const saved = async (part: string) => (await readdir(join(root, part)).catch(() => [])).sort();

test("says how many calls it will make before it gets ready, and leaves out what is held out", async () => {
  expect(await run({ repeat: "3" })).toBe(0);
  expect(lines[0]).toBe("Asking: 3 of 4 cases, repeat 3. At most 18 calls of a model.");
  expect(lines[1]).toBe("opened");
  expect(played).toEqual(["a", "a", "a", "b", "b", "b", "c", "c", "c"]);
});

test("a run stays on this computer until it is made the baseline, and later ones are compared with it", async () => {
  await run({ repeat: "2" });
  expect(await saved("evals")).toEqual([]);
  expect((await saved(".local/evals/runs/asking")).map((name) => name.split(".")[1])).toEqual(["json", "jsonl", "md"]);
  expect(await run({ "set-baseline": "latest" })).toBe(0);
  expect(await saved("evals/asking")).toEqual(["baseline.json", "baseline.md"]);
  const baseline = (await Bun.file(join(root, "evals/asking/baseline.json")).json()) as Batch;
  expect(baseline).toMatchObject({ status: "finished", meta: { model: "scripted:test", promptHash: "prompt-a", repeat: 2 }, scenarios: { a: { runs: 2, passed: 2 } } });
  expect(JSON.stringify(baseline)).not.toContain("big and raw");

  answers = { b: "bad" };
  expect(await run({ repeat: "2" }, { commit: "def", dirty: false })).toBe(1);
  expect(said()).toContain("What changed: code changed (abc → def).");
  expect(said()).toContain("| b About b | regression | 2/2 | 0/2 | now fails: the month (2/2 → 0/2) |");
});

test("a narrow run is compared only with the same cases and cannot be the baseline", async () => {
  await run();
  await run({ "set-baseline": "latest" });
  [lines, played] = [[], []];
  expect(await run({ group: "names" })).toBe(0);
  expect(played).toEqual(["c"]);
  expect(said()).toContain("Now 1, before 1.");
  expect(said()).toContain("0 new, 0 removed");
  expect(said()).toContain("Nothing in prompt, tools, model, code, days or repeat changed.");
  expect(await run({ "set-baseline": "latest" })).toBe(2);
  expect(await run({ case: "a,b" })).toBe(0);
  expect(played).toEqual(["c", "a", "b"]);
});

test("cases that are held out are played only when asked for, and then alone", async () => {
  expect(await run({ case: "d" })).toBe(2);
  expect(await run({ "held-out": true })).toBe(0);
  expect(played).toEqual(["d"]);
});

test("without an answer of the model a case is not run, and that is no regression", async () => {
  await run({ repeat: "2" });
  await run({ "set-baseline": "latest" });
  answers = { a: "away" };
  expect(await run({ repeat: "2" })).toBe(0);
  expect(said()).toContain("4 of 4 runs passed. 2 not run");
  expect(said()).toContain("| a About a | not run | 2/2 | 0/0 |");
});

test("a fault of the program is not taken for a silent provider, and the other cases are still saved", async () => {
  answers = { a: "bug" };
  expect(await run()).toBe(2);
  expect(said()).toContain("broken  a  undefined is not a function");
  expect(said()).toContain("2 of 2 runs passed.");
});

test("a wrong group, case, repeat or run is refused before anything starts", async () => {
  for (const wrong of [{ group: "nmaes" }, { case: "a,x" }, { repeat: "0" }, { "set-baseline": "latest" }]) expect(await run(wrong)).toBe(2);
  expect(said()).toContain("There is no nmaes. Groups: dates, names.");
  expect(lines).not.toContain("opened");
});
