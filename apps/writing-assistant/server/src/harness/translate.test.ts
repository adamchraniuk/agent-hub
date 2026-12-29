import { expect, test } from "bun:test";
import { loadRules } from "./prompt.ts";
import { jsonModel, silentModel } from "./testModel.ts";
import { translate } from "./translate.ts";

const rules = loadRules();

test("Polish text goes into English and the result carries the checks", async () => {
  const { model, prompts } = jsonModel({ sourceLanguage: "pl", translation: "Meeting at 10.", notes: "" });
  const result = await translate({ model, rules, request: { text: "Spotkanie o 10." } });
  expect(result).toEqual({
    status: "translated",
    sourceLanguage: "pl",
    targetLanguage: "en",
    translation: "Meeting at 10.",
    notes: "",
    warnings: [],
    rulesVersion: rules.version,
  });
  expect(prompts[0]).toContain("Spotkanie o 10.");
  expect(prompts[0]).toContain("Intrano Knowledge");
});

test("English text goes into Polish", async () => {
  const { model } = jsonModel({ sourceLanguage: "en", translation: "Dzień dobry", notes: "" });
  const result = await translate({ model, rules, request: { text: "Good morning" } });
  expect(result).toMatchObject({ status: "translated", sourceLanguage: "en", targetLanguage: "pl" });
});

test("a forced target wins over the detected direction and is named in the prompt", async () => {
  const { model, prompts } = jsonModel({ sourceLanguage: "pl", translation: "Cześć", notes: "" });
  const result = await translate({ model, rules, request: { text: "Cześć", target: "pl" } });
  expect(result).toMatchObject({ targetLanguage: "pl" });
  expect(prompts[0]).toContain('Target language: Polish (\\"pl\\")');
});

test("another language is not translated", async () => {
  const { model } = jsonModel({ sourceLanguage: "other", translation: "", notes: "" });
  const result = await translate({ model, rules, request: { text: "Guten Morgen" } });
  expect(result).toEqual({ status: "unsupported_language", rulesVersion: rules.version });
});

test("an empty translation is an error, not a result", async () => {
  const { model } = jsonModel({ sourceLanguage: "pl", translation: "  ", notes: "" });
  await expect(translate({ model, rules, request: { text: "Tak" } })).rejects.toThrow("empty translation");
});

test("a model that does not answer fails at the timeout", async () => {
  const call = translate({ model: silentModel(), rules, request: { text: "Tak" }, timeoutMs: 20 });
  await expect(call).rejects.toMatchObject({ name: "TimeoutError" });
});

test("a translation that loses a number is asked for once more", async () => {
  const { model, prompts } = jsonModel(
    { sourceLanguage: "en", translation: "Sprzedaż w trzecim kwartale 2026.", notes: "" },
    { sourceLanguage: "en", translation: "Sprzedaż w Q3 2026.", notes: "" },
  );
  const result = await translate({ model, rules, request: { text: "Sales in Q3 2026." } });
  expect(result).toMatchObject({ translation: "Sprzedaż w Q3 2026.", warnings: [] });
  expect(prompts).toHaveLength(2);
  expect(prompts[1]).toContain("missing number");
});

test("when the second answer is no better, the first one comes back with its warning", async () => {
  const { model, prompts } = jsonModel({ sourceLanguage: "en", translation: "Trzeci kwartał.", notes: "" });
  const result = await translate({ model, rules, request: { text: "Q3." } });
  expect(result).toMatchObject({ warnings: [{ kind: "number", value: "3" }] });
  expect(prompts).toHaveLength(2);
});

test("formatted segments keep their number, order and outer spaces", async () => {
  const { model } = jsonModel({ sourceLanguage: "pl", segments: ["Read the", "rules", "today."], notes: "" });
  const request = { text: "Przeczytaj regulamin\ndzisiaj.", segments: ["Przeczytaj ", "regulamin", "dzisiaj."] };
  expect(await translate({ model, rules, request })).toMatchObject({
    translation: "Read the rules\ntoday.",
    segments: ["Read the ", "rules", "today."],
    warnings: [],
  });
});

test("a changed number of segments is a format warning without segments", async () => {
  const { model } = jsonModel({ sourceLanguage: "pl", segments: ["Read the rules"], notes: "" });
  const request = { text: "Przeczytaj regulamin", segments: ["Przeczytaj ", "regulamin"] };
  const result = await translate({ model, rules, request });
  expect(result).toMatchObject({ translation: "Read the rules", warnings: [{ kind: "format" }] });
  expect(result).not.toHaveProperty("segments");
});
