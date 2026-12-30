import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { endUsage } from "model-usage";
import type { TranslateResult } from "../shared/types.ts";
import { loadRules } from "../server/src/harness/prompt.ts";
import { translate } from "../server/src/harness/translate.ts";
import cases from "./cases.json";
import { cell, languageModel, latency, modelSpec, runAll, wrongLanguage } from "./runner.ts";
import { problemsOf, type Case } from "./score.ts";

type Outcome = {
  testCase: Case;
  result?: TranslateResult;
  error?: string;
  ms: number;
  problems: string[];
};

const rules = loadRules();

async function runCase(testCase: Case): Promise<Outcome> {
  const started = performance.now();
  try {
    const result = await translate({ model: languageModel, rules, request: { text: testCase.text, segments: testCase.segments }, notesIn: testCase.notesIn });
    return { testCase, result, ms: performance.now() - started, problems: [...problemsOf(testCase, result), ...(testCase.notesIn && result.status === "translated" ? wrongLanguage([result.notes], testCase.notesIn) : [])] };
  } catch (cause) {
    const error = cause instanceof Error ? `${cause.name}: ${cause.message}` : String(cause);
    return { testCase, error, ms: performance.now() - started, problems: [error] };
  }
}

function report(outcomes: Outcome[]): string {
  const passed = outcomes.filter((outcome) => outcome.problems.length === 0).length;
  const detected = outcomes.filter((outcome) => {
    const result = outcome.result;
    if (!result) return false;
    const language = result.status === "unsupported_language" ? "other" : result.sourceLanguage;
    return language === outcome.testCase.expected;
  }).length;
  const rows = outcomes.map(({ testCase, result, ms, problems }) => {
    const output = result?.status === "translated" ? result.translation : result ? "(unsupported)" : "(error)";
    return `| ${testCase.id} | ${cell(testCase.text)} | ${cell(output)} | ${Math.round(ms)} | ${problems.length ? cell(problems.join("; ")) : "ok"} |`;
  });

  return [
    "# Translation eval",
    "",
    `Model: \`${modelSpec}\` · rules \`${rules.version}\` · ${new Date().toISOString().slice(0, 10)}`,
    "",
    `- Cases passed: **${passed}/${outcomes.length}**`,
    `- Language detected correctly: ${detected}/${outcomes.length}`,
    `- Latency: ${latency(outcomes)}`,
    "",
    "A case fails on a wrong language, a text left untranslated, a warning from the checks, a missing required fragment, a followed instruction or a changed line count.",
    "",
    "| Case | Source | Translation | ms | Result |",
    "|---|---|---|---|---|",
    ...rows,
    "",
  ].join("\n");
}

const outcomes = await runAll(cases as Case[], runCase);
const path = join(import.meta.dir, "results.md");
writeFileSync(path, report(outcomes));
const failed = outcomes.filter((outcome) => outcome.problems.length > 0);
console.log(`${outcomes.length - failed.length}/${outcomes.length} passed, written to ${path}`);
for (const outcome of failed) console.log(`  ${outcome.testCase.id}: ${outcome.problems.join("; ")}`);
await endUsage();
