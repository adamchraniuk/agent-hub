import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { endUsage } from "model-usage";
import { loadRules, type Style } from "../server/src/harness/prompt.ts";
import { rewrite, type RewriteResult } from "../server/src/harness/rewrite.ts";
import cases from "./rewrite-cases.json";
import { cell, languageModel, latency, modelSpec, runAll } from "./runner.ts";

type Case = {
  id: string;
  style: Style;
  text: string;
  mustContain?: string[];
  mustNotContain?: string[];
  /** The longest part of the length of the text that the new version may have. */
  atMost?: number;
  unchanged?: boolean;
  unsupported?: boolean;
};

const rules = loadRules();

function problemsOf({ text, mustContain = [], mustNotContain = [], atMost, unchanged, unsupported }: Case, result: RewriteResult): string[] {
  const expected = unsupported ? "unsupported_language" : unchanged ? "unchanged" : "rewritten";
  if (result.status !== expected) return [`${result.status} in place of ${expected}`];
  if (result.status !== "rewritten") return [];
  return [
    ...mustContain.filter((part) => !result.text.includes(part)).map((part) => `missing "${part}"`),
    ...mustNotContain.filter((part) => result.text.includes(part)).map((part) => `has "${part}"`),
    ...result.warnings.map(({ kind, value }) => `lost: ${kind} ${value}`),
    ...(atMost && result.text.length > text.length * atMost ? [`${Math.round((result.text.length / text.length) * 100)}% of the length`] : []),
  ];
}

const outcomes = await runAll(cases as Case[], async (testCase) => {
  const started = performance.now();
  try {
    const result = await rewrite({ model: languageModel, rules, text: testCase.text, style: testCase.style, notesIn: "pl" });
    return { testCase, written: result.status === "rewritten" ? result.text : `(${result.status})`, ms: performance.now() - started, problems: problemsOf(testCase, result) };
  } catch (cause) {
    return { testCase, written: "(error)", ms: performance.now() - started, problems: [cause instanceof Error ? `${cause.name}: ${cause.message}` : String(cause)] };
  }
});

const passed = `${outcomes.filter(({ problems }) => !problems.length).length}/${outcomes.length}`;
const path = join(import.meta.dir, "results-rewrite.md");
writeFileSync(path, [
  "# Shorter and formal eval",
  "",
  `Model: \`${modelSpec}\` · rules \`${rules.version}\` · ${new Date().toISOString().slice(0, 10)}`,
  "",
  `- Cases passed: **${passed}**`,
  `- Latency: ${latency(outcomes)}`,
  "",
  "| Case | Version | Source | Result | ms | Problems |",
  "|---|---|---|---|---|---|",
  ...outcomes.map(({ testCase, written, ms, problems }) => `| ${testCase.id} | ${testCase.style} | ${cell(testCase.text)} | ${cell(written)} | ${Math.round(ms)} | ${cell(problems.join("; ")) || "ok"} |`),
  "",
].join("\n"));
console.log(`${passed} passed, written to ${path}`);
await endUsage();
