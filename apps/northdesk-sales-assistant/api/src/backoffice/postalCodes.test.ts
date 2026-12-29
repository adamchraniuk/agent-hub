import { expect, test } from "bun:test";
import { postalCodeFitsCity, postalPrefixes } from "./postalCodes.ts";

test("a postal code fits a known city by its first two digits, whatever the case, accents or inflection", () => {
  expect(postalCodeFitsCity("00-120", "Warszawa")).toBe(true);
  expect(postalCodeFitsCity("04-999", "warszawa")).toBe(true);
  expect(postalCodeFitsCity("05-500", "Warszawa")).toBe(false);
  expect(postalCodeFitsCity("15-521", "Warszawa")).toBe(false);
  expect(postalCodeFitsCity("15521", "Bialystok")).toBe(true);
  expect(postalCodeFitsCity("31-147", "Krakowie")).toBe(true);
  expect(postalCodeFitsCity("90-006", "Łodzi")).toBe(true);
  expect(postalCodeFitsCity("33-300", "Nowy Sącz")).toBe(true);
  expect(postalCodeFitsCity("43-300", "Bielsko-Biała")).toBe(true);
  expect(postalPrefixes("Wrocław")).toBe("50–54");
});

test("an unknown city or a malformed code is not judged", () => {
  expect(postalCodeFitsCity("12-345", "Pcim")).toBeUndefined();
  expect(postalCodeFitsCity("1234", "Warszawa")).toBeUndefined();
  expect(postalPrefixes("Pcim")).toBeUndefined();
});
