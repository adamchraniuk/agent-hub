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

test("a town whose name starts like a city's is not that city", () => {
  for (const [code, town] of [["97-500", "Radomsko"], ["39-400", "Tarnobrzeg"], ["42-700", "Lubliniec"], ["11-015", "Olsztynek"], ["77-100", "Bytów"], ["06-330", "Chorzele"]] as const) {
    expect([town, postalCodeFitsCity(code, town)]).toEqual([town, undefined]);
  }
});

test("a city is known in the cases that an address is written in", () => {
  const written = { "26-600": ["Radom", "Radomiu", "Radomia"], "20-001": ["Lublinie"], "10-001": ["Olsztyna"], "41-900": ["Bytomiu"], "40-001": ["Katowicach"], "45-001": ["Opolu"], "43-300": ["Bielsku-Białej"], "65-001": ["Zielonej Górze"], "66-400": ["Gorzowie Wielkopolskim"], "00-120": ["Warszawie", "Warsaw"], "25-001": ["Kielcach"] };
  for (const [code, cities] of Object.entries(written)) for (const city of cities) {
    expect([city, postalCodeFitsCity(code, city)]).toEqual([city, true]);
    expect([city, postalCodeFitsCity("99-999", city)]).toEqual([city, false]);
  }
});
