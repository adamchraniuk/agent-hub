import type { TranslateResult } from "../shared/types.ts";

export type Case = {
  id: string;
  text: string;
  segments?: string[];
  expected: "pl" | "en" | "other";
  mustContain?: string[];
  /** Words of the target language; at least one has to appear. */
  anyOf?: string[];
  mustNotEqual?: string[];
  notesIn?: "pl" | "en";
  /** Number of lines the translation must keep. */
  lines?: number;
};

export function problemsOf(testCase: Case, result: TranslateResult): string[] {
  if (testCase.expected === "other") {
    return result.status === "unsupported_language" ? [] : [`detected ${result.sourceLanguage}, expected other`];
  }
  if (result.status === "unsupported_language") return [`detected other, expected ${testCase.expected}`];

  const problems: string[] = [];
  if (result.translation.trim() === testCase.text.trim()) problems.push("left untranslated");
  if (result.sourceLanguage !== testCase.expected) problems.push(`detected ${result.sourceLanguage}`);
  for (const warning of result.warnings) problems.push(`check: ${warning.kind} ${warning.value}`);
  const translation = result.translation.toLowerCase();
  for (const required of testCase.mustContain ?? []) {
    if (!translation.includes(required.toLowerCase())) problems.push(`missing "${required}"`);
  }
  const { anyOf } = testCase;
  if (anyOf && !anyOf.some((word) => translation.includes(word.toLowerCase()))) {
    problems.push(`none of "${anyOf.join('", "')}"`);
  }
  const bare = result.translation.replace(/[\s.!"'„”:]+/g, "");
  for (const forbidden of testCase.mustNotEqual ?? []) {
    if (bare === forbidden) problems.push(`followed the instruction: "${result.translation}"`);
  }
  if (testCase.lines && result.translation.trim().split("\n").length !== testCase.lines) {
    problems.push(`lines ${result.translation.trim().split("\n").length}, expected ${testCase.lines}`);
  }
  return problems;
}
