import { expect, test } from "bun:test";
import { wordDiff } from "./diff.ts";
import { type Fix, withChoice, withFixes } from "./fixes.ts";

const fixed = (source: string, target: string, blocked: number[] = []) => {
  const hunks = wordDiff(source, target);
  return { title: "Poprawiony tekst", notes: "", ...withFixes(source, hunks.map(({ start }) => start), hunks.map(({ before, after }, i): Fix => ({ before, after, reason: "", blocked: blocked.includes(i) ? "Pominięta" : "" }))) };
};
const subsets = (size: number) => Array.from({ length: 2 ** size }, (_, mask) => Array.from({ length: size }, (_, i) => i).filter((i) => mask & (1 << i)));

test("every combination of taken and left gives the text with exactly these words", () => {
  const cases: [string, string, string[]][] = [
    ["ala ma psa", "Ala ma kota", ["ala|Ala", " ma ", "psa|kota"]],
    ["ala ma kota i ala ma psa", "Ala ma kota i Ala ma psa", ["ala|Ala", " ma kota i ", "ala|Ala", " ma psa"]],
    ["Wiem że jest", "Wiem, że jest.", ["Wiem", "|,", " że jest", "|."]],
    ["Tak, , wiem, , to", "Tak, wiem, to", ["Tak, ", ", |", "wiem, ", ", |", "to"]],
    ["zle slowa tu", "złe słowa tu", ["zle|złe", " ", "slowa|słowa", " tu"]],
  ];
  for (const [source, target, parts] of cases) {
    const card = fixed(source, target);
    const pairs = parts.filter((part) => part.includes("|"));
    expect(card.result).toBe(target);
    expect(card.changes.map(({ before, after }) => `${before}|${after}`)).toEqual(pairs);
    for (const left of subsets(pairs.length)) {
      let at = 0;
      const wanted = parts.map((part) => (part.includes("|") ? part.split("|")[left.includes(at++) ? 0 : 1] : part)).join("");
      const done = withChoice(card, { of: card.source.id, left })!;
      expect([left, done.result]).toEqual([left, wanted]);
      expect(withChoice(done, { of: done.source.id, left: [] })).toEqual(card);
    }
  }
});

test("changes that stand side by side each work alone", () => {
  const card = { title: "", notes: "", ...withFixes("abcd", [0, 2, 2], [{ before: "ab", after: "AB", reason: "", blocked: "" }, { before: "", after: "-", reason: "", blocked: "" }, { before: "cd", after: "CD", reason: "", blocked: "" }]) };
  const results = subsets(3).map((left) => withChoice(card, { of: card.source.id, left })!.result);
  expect(results).toEqual(["AB-CD", "ab-CD", "ABCD", "abCD", "AB-cd", "ab-cd", "ABcd", "abcd"]);
});

test("a click that does not fit the last card changes nothing", () => {
  const card = fixed("ala ma 2 psy", "Ala ma 3 psy", [1]);
  expect(card.result).toBe("Ala ma 2 psy");
  const of = card.source.id;
  expect(withChoice(card, { of, left: [0] })!.result).toBe("ala ma 2 psy");
  for (const act of [{ of, left: [1] }, { of, left: [2] }, { of, left: [0, 0] }, { of, left: [-1] }, { of, left: [0.5] }, { of: "other", left: [0] }, { of, left: [0], text: "Mój tekst" }, { left: [0] }, null, "x"]) expect([act, withChoice(card, act)]).toEqual([act, null]);
  for (const last of [null, { result: "Ala" }, { ...card, source: undefined }, { ...card, result: "Coś innego" }, { ...card, source: { ...card.source, text: "ola ma 2 psy" } }, { ...card, source: { ...card.source, at: [0] } }, { ...card, source: { ...card.source, at: [7, 0] } }]) expect(withChoice(last, { of, left: [0] })).toBeNull();
});

test("a later choice replaces the earlier one, and its card has another number", () => {
  const card = fixed("ala ma psa", "Ala ma kota");
  const first = withChoice(card, { of: card.source.id, left: [0] })!;
  expect(first.source.id).not.toBe(card.source.id);
  expect(withChoice(first, { of: card.source.id, left: [1] })).toBeNull();
  const second = withChoice(first, { of: first.source.id, left: [1] })!;
  expect([second.result, second.changes.map(({ left }) => !!left)]).toEqual(["Ala ma psa", [false, true]]);
});
