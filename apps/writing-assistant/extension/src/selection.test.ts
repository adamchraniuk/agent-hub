import { expect, test } from "bun:test";
import { withOriginalSpacing } from "../../shared/segments.ts";
import { sameCharacters } from "./selection.ts";

test("the replacement keeps the spacing around the original selection", () => {
  expect(withOriginalSpacing(" Dzień dobry\n", "Good morning")).toBe(" Good morning\n");
  expect(withOriginalSpacing("Tak", " Yes \n")).toBe("Yes");
});

test("text read node by node matches the selection whatever the spacing between nodes", () => {
  expect(sameCharacters("Ala\nma kota", "Ala ma\n\nkota")).toBe(true);
  expect(sameCharacters("Ala ma ukrytego kota", "Ala ma kota")).toBe(false);
});
