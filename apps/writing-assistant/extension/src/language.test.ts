import { expect, test } from "bun:test";
import { languageOfBrowser } from "./language.ts";

test("a Polish browser gets Polish, every other one English", () => {
  expect(["pl", "pl-PL", "en-GB", "de", "plt"].map(languageOfBrowser)).toEqual(["pl", "pl", "en", "en", "en"]);
});
