import { expect, test } from "bun:test";
import { applyChanges } from "../../../shared/changes.ts";
import { wordDiff } from "./diff.ts";

const pairs = (source: string, target: string) => wordDiff(source, target).map(({ before, after }) => [before, after]);

test("equal texts have no changes", () => {
  expect(wordDiff("Ala ma kota.", "Ala ma kota.")).toEqual([]);
});

test("neighbouring single-word fixes stay separate", () => {
  expect(pairs("Prosze bardzo o pomoz", "Proszę bardzo o pomoc")).toEqual([["Prosze", "Proszę"], ["pomoz", "pomoc"]]);
  expect(pairs("wziąść ksiażkę", "wziąć książkę")).toEqual([["wziąść", "wziąć"], ["ksiażkę", "książkę"]]);
});

test("a rewritten phrase is one change", () => {
  expect(pairs("Biuro w dniu dzisiejszym jest zamknięte.", "Biuro dziś jest zamknięte.")).toEqual([
    ["w dniu dzisiejszym", "dziś"],
  ]);
});

test("an added comma is an insertion with offsets into the source", () => {
  expect(wordDiff("Wiem że tak", "Wiem, że tak")).toEqual([{ start: 4, end: 4, before: "", after: "," }]);
});

test("applying all changes gives the target, applying none gives the source", () => {
  const samples: [string, string][] = [
    ["", "nowy tekst"],
    ["stary tekst", ""],
    ["Ala  ma\nkota i psa", "Ola ma kota, psa\ni rybkę"],
    ["Hej 😊 co tam", "Hej, co tam? 😊"],
  ];
  for (const [source, target] of samples) {
    expect(applyChanges(source, wordDiff(source, target))).toBe(target);
    expect(applyChanges(source, [])).toBe(source);
  }
});
