import { expect, test } from "bun:test";
import type { HubMessage, TextData } from "./contract";
import { beforeChanges, beforeVersion, correctionOf, textWith, wordsIn } from "./textChanges";

const change = (before: string, after: string, blocked = "") => ({ before, after, reason: "", blocked });
const found = (said: string, result: string, ...changes: TextData["changes"]) => beforeChanges(said, { result, changes });
/** The two texts must come back from the pieces, or the window would show something that nobody wrote. */
const sides = (pieces: NonNullable<ReturnType<typeof beforeChanges>>["pieces"]) => (["before", "after"] as const).map((side) => pieces.map((p) => (typeof p === "string" ? p : p.blocked ? p.before : p[side])).join(""));

test("the text is found inside the message, with the request before it, after it or around it", () => {
  const [before, after] = ["Wczoraj poszłem do sklepu.", "Wczoraj poszedłem do sklepu."];
  for (const said of [before, `Popraw błędy: ${before}`, `${before}\n\nPopraw to.`, `Popraw „${before}”`]) {
    const one = found(said, after, change("poszłem", "poszedłem"))!;
    expect(one.text).toBe(before);
    expect(sides(one.pieces)).toEqual([before, after]);
  }
});

test("added and removed words, repeated words and changes at the ends stand in their places", () => {
  const cases: [string, string, TextData["changes"]][] = [
    ["Wiem że jest", "Wiem, że jest.", [change("", ","), change("", ".")]],
    ["to jest to to miejsce", "to jest to miejsce", [change("to ", "")]],
    ["ala ma kota i ala ma psa", "Ala ma kota i Ala ma psa", [change("ala", "Ala"), change("ala", "Ala")]],
    ["a a a b", "a a, a c", [change("", ","), change("b", "c")]],
  ];
  for (const [before, after, changes] of cases) expect([before, sides(found(`Popraw: ${before}`, after, ...changes)!.pieces)]).toEqual([before, [before, after]]);
});

test("a change that was left out is marked in the text only when its place is certain", () => {
  const blocked = change("9:00", "10:00", "Pominięta");
  expect(found("Popraw: otwrte o 9:00", "otwarte o 9:00", change("otwrte", "otwarte"), blocked)!.pieces).toContainEqual(blocked);
  expect(found("Popraw: otwrte 9:00 i 9:00", "otwarte 9:00 i 9:00", change("otwrte", "otwarte"), blocked)!.pieces).not.toContainEqual(blocked);
});

test("nothing is guessed, and a hard text does not hold the page", () => {
  expect(found("Popraw: zupełnie inny tekst", "Wczoraj poszedłem", change("poszłem", "poszedłem"))).toBeNull();
  const started = performance.now();
  found("a".repeat(5500), `${"a".repeat(4000)}b`, ...Array.from({ length: 50 }, () => change("a", "")));
  expect(performance.now() - started).toBeLessThan(2000);
});

const text = (result: string, ...changes: TextData["changes"]): TextData => ({ title: "Tekst", result, changes, notes: "", warnings: [] });
const person = (id: string, said: string): HubMessage => ({ id, role: "user", parts: [{ type: "text", text: said }] });
const answer = (id: string, data: TextData, artifact: string, version: number, more = {}): HubMessage => ({ id, role: "assistant", metadata: { agentId: "writing", runId: id, ...more }, parts: [{ type: "data-text", data }, { type: "data-artifact", data: { kind: "text", key: artifact, name: "Tekst", id: artifact, version } }] });

test("before a version stood the person's text, their whole message, or the last result", () => {
  const talk = [
    person("1", "Popraw: poszłem dziś"), answer("2", text("poszedłem dziś", change("poszłem", "poszedłem")), "a", 1),
    person("3", "A teraz po angielsku"), answer("4", text("I went today"), "a", 2),
    person("5", "Przetłumacz: Dobranoc"), answer("6", text("Good night"), "b", 1),
    person("7", "Papier i popraw: poszłem"), answer("8", text("poszedłem", change("poszłem", "poszedłem")), "c", 1, { asked: "popraw: poszłem" }),
  ];
  expect(beforeVersion(talk, "a", 1)).toEqual({ text: "poszłem dziś", exact: true });
  expect(beforeVersion(talk, "a", 2)).toEqual({ text: "poszedłem dziś", exact: true });
  expect(beforeVersion(talk, "b", 1)).toEqual({ text: "Przetłumacz: Dobranoc", exact: false });
  expect(beforeVersion(talk, "c", 1)).toEqual({ text: "poszłem", exact: true });
  expect(beforeVersion(talk, "a", 3)).toBeNull();
  expect(beforeVersion([answer("9", text("poszedłem"), "a", 1, { continued: true })], "a", 1)).toBeNull();
});

test("words are counted without the signs between them", () => expect([wordsIn("Udział kosztuje 120 zł – razem."), wordsIn(" ")]).toEqual([5, 0]));

/** A card as the agent sends it now: with the text before and the places of the changes. */
const corrected = (before: string, at: number[], changes: TextData["changes"], result: string): TextData => ({ ...text(result, ...changes), source: { id: "x", text: before, at } });

test("taking and leaving every combination gives the right text, also side by side, for signs and for repeated words", () => {
  const cases: [string, number[], TextData["changes"], string[]][] = [
    ["ala ma kota i ala ma psa", [0, 14], [change("ala", "Ala"), change("ala", "Ala")], ["Ala ma kota i Ala ma psa", "ala ma kota i Ala ma psa", "Ala ma kota i ala ma psa", "ala ma kota i ala ma psa"]],
    ["zle slowa", [0, 4], [change("zle", "złe"), change("slowa", "słowa")], ["złe słowa", "zle słowa", "złe slowa", "zle slowa"]],
    ["abcd", [0, 2], [change("ab", "AB"), change("", "-")], ["AB-cd", "ab-cd", "ABcd", "abcd"]],
    ["Wiem że to to jest", [4, 11], [change("", ","), change("to ", "")], ["Wiem, że to jest", "Wiem że to jest", "Wiem, że to to jest", "Wiem że to to jest"]],
  ];
  for (const [before, at, changes, results] of cases) {
    const { pieces } = correctionOf(corrected(before, at, changes, results[0]!), null)!;
    expect(results.map((_, mask) => textWith(pieces, new Set(changes.filter((_, i) => mask & (1 << i)))))).toEqual(results);
  }
});

test("a change stands where the agent says and not at the first place that fits, and a saved choice comes back", () => {
  const second = corrected("a, a a", [4], [change("", ",")], "a, a, a");
  expect(correctionOf(second, null)!.pieces.map((p) => (typeof p === "string" ? p : "+"))).toEqual(["a, a", "+", " a"]);
  const changes = [change("9:00", "10:00", "Pominięta"), { ...change("zle", "złe"), left: true }, change("slowa", "słowa")];
  const saved = corrected("9:00 i 9:00 zle slowa", [7, 12, 16], changes, "9:00 i 9:00 zle słowa");
  const { text: before, pieces } = correctionOf(saved, null)!;
  expect([before, pieces[0], pieces[1]]).toEqual(["9:00 i 9:00 zle slowa", "9:00 i ", changes[0]!]);
  expect(textWith(pieces, new Set())).toBe("9:00 i 9:00 złe słowa");
});

test("a card that does not agree with itself has nothing to take or leave", () => {
  const good = [change("zle", "złe")];
  for (const card of [corrected("zle", [1], good, "złe"), corrected("zle", [], good, "złe"), corrected("zle", [0], good, "inne"), corrected("zle zle", [4, 0], [...good, ...good], "złe złe")]) expect(correctionOf(card, { text: "zle", exact: true })).toBeNull();
  expect(correctionOf(text("złe", ...good), { text: "zle", exact: true })!.pieces).toEqual(good);
  expect(correctionOf(text("złe", ...good), { text: "Popraw: zle", exact: false })).toBeNull();
  expect(correctionOf(text("złe", ...good), null)).toBeNull();
});

test("a card that has the text before needs no conversation", () => {
  const card = corrected("zle", [0], [change("zle", "złe")], "złe");
  expect(beforeVersion([answer("1", card, "a", 1, { continued: true }), answer("2", card, "a", 2)], "a", 2)).toEqual({ text: "zle", exact: true });
});
