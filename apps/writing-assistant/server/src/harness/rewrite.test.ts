import { expect, test } from "bun:test";
import { loadRules } from "./prompt.ts";
import { rewrite } from "./rewrite.ts";
import { jsonModel } from "./testModel.ts";

const rules = loadRules();
const TEXT = "Chcę powiedzieć, że spotkanie o 10:00 w Intrano Knowledge jest przeniesione na 5 marca. Zapisy: zapisy@example.com";
const SHORT = "Spotkanie o 10:00 w Intrano Knowledge przeniesione na 5 marca. Zapisy: zapisy@example.com";
const answer = (text: string, language = "pl") => ({ language, text, notes: "" });
const write = async (style: "shorter" | "formal", text: string, ...answers: unknown[]) => {
  const { model, prompts } = jsonModel(...answers);
  return { done: await rewrite({ model, rules, text, style }), prompts };
};

test("a version that keeps everything comes back after one question", async () => {
  const { done, prompts } = await write("shorter", TEXT, answer(SHORT));
  expect(done).toEqual({ status: "rewritten", text: SHORT, notes: "", warnings: [] });
  expect(prompts).toHaveLength(1);
  expect(prompts[0]).toContain("Version to write: Shorter.");
});

test("a lost number, address or name is asked for once more, and said when it is still missing", async () => {
  const lost = "Spotkanie przeniesione na 5 marca.";
  const mended = await write("shorter", TEXT, answer(lost), answer(SHORT));
  expect(mended.done).toMatchObject({ text: SHORT, warnings: [] });
  for (const value of ["10", "zapisy@example.com", "Intrano Knowledge"]) expect(mended.prompts[1]).toContain(value);
  const { done } = await write("formal", TEXT, answer(lost));
  expect(done).toMatchObject({ status: "rewritten", warnings: [{ kind: "number", value: "10" }, { kind: "email", value: "zapisy@example.com" }, { kind: "term", value: "Intrano" }, { kind: "term", value: "Intrano Knowledge" }] });
});

test("a fact that the text does not have is never shown", async () => {
  for (const extra of [" Koszt to 120 zł.", " Więcej na https://example.com/zapisy.", " Kontakt: biuro@example.com."]) {
    const made = `Informujemy, że ${TEXT}${extra}`;
    expect((await write("formal", TEXT, answer(made))).done.status).toBe("added_facts");
    const mended = await write("formal", TEXT, answer(made), answer(`Informujemy: ${TEXT}`));
    expect(mended.done).toMatchObject({ status: "rewritten", text: `Informujemy: ${TEXT}` });
    expect(mended.prompts[1]).toContain("the text does not have this");
  }
  const lost = await write("formal", TEXT, answer(`${TEXT} Koszt to 120 zł.`), answer("Informujemy o zmianie na 5 marca."));
  expect(lost.done).toMatchObject({ status: "rewritten", text: "Informujemy o zmianie na 5 marca." });
});

test("the same text or a longer one is no new version", async () => {
  expect((await write("formal", TEXT, answer(` ${TEXT}\n`))).done).toEqual({ status: "unchanged" });
  const longer = await write("shorter", "Jutro wolne.", answer("Jutro mamy wolne."));
  expect([longer.done.status, longer.prompts.length]).toEqual(["unchanged", 2]);
  expect((await write("formal", "Jutro wolne.", answer("Jutro biuro jest nieczynne."))).done.status).toBe("rewritten");
});

test("another language is refused and an empty answer is an error", async () => {
  expect((await write("shorter", "Guten Morgen", answer("", "other"))).done).toEqual({ status: "unsupported_language" });
  expect(write("shorter", TEXT, answer(" "))).rejects.toThrow("empty");
});
