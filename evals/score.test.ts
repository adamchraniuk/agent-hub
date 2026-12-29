import { expect, test } from "bun:test";
import type { TranslateResult } from "../shared/types.ts";
import cases from "./cases.json";
import { problemsOf, type Case } from "./score.ts";

const all = cases as Case[];
const supported = all.flatMap((testCase) => (testCase.expected === "other" ? [] : [{ testCase, language: testCase.expected }]));

function answer(sourceLanguage: "pl" | "en", translation: string): TranslateResult {
  const targetLanguage = sourceLanguage === "pl" ? "en" : "pl";
  return { status: "translated", sourceLanguage, targetLanguage, translation, notes: "", warnings: [], rulesVersion: "test" };
}

test("a model that returns the source text passes no case", () => {
  for (const { testCase, language } of supported) {
    expect(problemsOf(testCase, answer(language, testCase.text))).toContain("left untranslated");
    expect(problemsOf(testCase, answer(language, `${testCase.text} `)).length).toBeGreaterThan(0);
  }
});

test("every supported case names something of the target language", () => {
  const unnamed = supported.filter(({ testCase }) => {
    const words = [...(testCase.mustContain ?? []), ...(testCase.anyOf ?? [])];
    return !words.some((word) => !testCase.text.toLowerCase().includes(word.toLowerCase()));
  });
  expect(unnamed.map(({ testCase }) => testCase.id)).toEqual([]);
});
