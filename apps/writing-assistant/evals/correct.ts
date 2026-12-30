import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { endUsage } from "model-usage";
import { applyChanges } from "../shared/changes.ts";
import type { CorrectResult } from "../shared/types.ts";
import { correct } from "../server/src/harness/correct.ts";
import { loadRules } from "../server/src/harness/prompt.ts";
import cases from "./correct-cases.json";
import { cell, languageModel, latency, modelSpec, runAll, wrongLanguage } from "./runner.ts";

type Case = {
  id: string;
  text: string;
  segments?: string[];
  mustContain?: string[];
  mustNotContain?: string[];
  /** The text has no errors, so any change is unneeded. */
  clean?: boolean;
  unsupported?: boolean;
  notesIn?: "pl" | "en";
};

type Outcome = { testCase: Case; result?: CorrectResult; corrected: string; ms: number; problems: string[] };

const rules = loadRules();

function correctedText({ text, segments }: Case, result: CorrectResult): string {
  if (result.status !== "corrected") return text;
  const { changes } = result;
  return (segments ?? [text])
    .map((segment, index) => applyChanges(segment, changes.filter((change) => change.segment === index)))
    .join("");
}

function problemsOf(testCase: Case, result: CorrectResult, corrected: string): string[] {
  if (testCase.unsupported) return result.status === "unsupported_language" ? [] : ["corrected an unsupported language"];
  if (result.status === "unsupported_language") return ["detected other"];
  if (testCase.clean) return result.changes.map(({ before, after }) => `unneeded: "${before}" → "${after}"`);
  return [
    ...(testCase.notesIn ? wrongLanguage([...result.changes.map(({ reason }) => reason), result.notes], testCase.notesIn) : []),
    ...(testCase.mustContain ?? []).filter((text) => !corrected.includes(text)).map((text) => `missing "${text}"`),
    ...(testCase.mustNotContain ?? []).filter((text) => corrected.includes(text)).map((text) => `still has "${text}"`),
    ...result.changes.flatMap(({ warnings }) => warnings.map(({ kind, value }) => `blocked: ${kind} ${value}`)),
    ...result.changes.filter(({ reason }) => !reason).map(({ before, after }) => `no reason: "${before}" → "${after}"`),
  ];
}

async function runCase(testCase: Case): Promise<Outcome> {
  const started = performance.now();
  try {
    const { text, segments } = testCase;
    const result = await correct({ model: languageModel, rules, request: { text, segments }, notesIn: testCase.notesIn });
    const ms = performance.now() - started;
    const corrected = correctedText(testCase, result);
    return { testCase, result, corrected, ms, problems: problemsOf(testCase, result, corrected) };
  } catch (cause) {
    const error = cause instanceof Error ? `${cause.name}: ${cause.message}` : String(cause);
    return { testCase, corrected: "(error)", ms: performance.now() - started, problems: [error] };
  }
}

const outcomes = await runAll(cases as Case[], runCase);
const passed = (some: Outcome[]) => `${some.filter(({ problems }) => problems.length === 0).length}/${some.length}`;
const clean = outcomes.filter(({ testCase }) => testCase.clean);
const faulty = outcomes.filter(({ testCase }) => !testCase.clean && !testCase.unsupported);

const report = [
  "# Correction eval",
  "",
  `Model: \`${modelSpec}\` · rules \`${rules.version}\` · ${new Date().toISOString().slice(0, 10)}`,
  "",
  `- Cases passed: **${passed(outcomes)}**`,
  `- Texts with errors corrected as expected: ${passed(faulty)}`,
  `- Texts without errors left alone: ${passed(clean)}`,
  `- Latency: ${latency(outcomes)}`,
  "",
  "| Case | Source | Corrected | ms | Result |",
  "|---|---|---|---|---|",
  ...outcomes.map(
    ({ testCase, corrected, ms, problems }) =>
      `| ${testCase.id} | ${cell(testCase.text)} | ${cell(corrected)} | ${Math.round(ms)} | ${cell(problems.join("; ")) || "ok"} |`,
  ),
  "",
].join("\n");
const path = join(import.meta.dir, "results-correct.md");
writeFileSync(path, report);
console.log(`${passed(outcomes)} passed, written to ${path}`);
await endUsage();
