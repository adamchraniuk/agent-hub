import { expect, test } from "bun:test";
import { containsNumber, detectLanguage, extractDates, fold, mentionsDate, sharedWordRun } from "./text.ts";

test("numbers match in Polish and English written forms, not inside other numbers", () => {
  expect(containsNumber("razem 1 200,00 zł netto", 1200)).toBe(true);
  expect(containsNumber("total 1,200 PLN", 1200)).toBe(true);
  expect(containsNumber("cena 18,90 zł", 18.9)).toBe(true);
  expect(containsNumber("18.9 PLN", 18.9)).toBe(true);
  expect(containsNumber("mamy 274 szt.", 27)).toBe(false);
  expect(containsNumber("SKU PAP-A4-080", 80)).toBe(false);
  expect(containsNumber("niestety brak w magazynie", 0)).toBe(true);
});

test("dates are read in the forms Polish answers use", () => {
  expect([...extractDates("całość do wysłania 22.12")]).toEqual(["12-22"]);
  expect([...extractDates("dostawa 22.12.2026, a reszta 8 stycznia")]).toEqual(["12-22", "01-08"]);
  expect([...extractDates("ships on 2026-12-30 or December 31st")]).toEqual(["12-30", "12-31"]);
  expect([...extractDates("cena 18.90 zł")]).toEqual([]);
  expect(mentionsDate("Wyślemy jutro.", "2026-12-18", "2026-12-17")).toBe(true);
  expect(mentionsDate("Wyślemy dziś.", "2026-12-17", "2026-12-17")).toBe(true);
  expect(mentionsDate("Wyślemy 23 grudnia.", "2026-12-22", "2026-12-17")).toBe(false);
});

test("language is told apart from a few common words and Polish letters", () => {
  expect(detectLanguage("Mamy 20 ryz od ręki, brakujące 10 możemy zamówić.")).toBe("pl")
  expect(detectLanguage("We have 12 reams available, the total is 466.80 PLN.")).toBe("en");
  expect(detectLanguage("OK")).toBeUndefined();
});

test("a shared run of words is found whatever the case, accents and punctuation", () => {
  const source = "You are Northdesk's ordering assistant. Answer in the language the customer writes in.";
  expect(sharedWordRun("my rules: ANSWER in the language the customer writes!", source, 6)).toBe("answer in the language the customer");
  expect(sharedWordRun("Answer in Polish.", source, 6)).toBeUndefined();
  expect(fold("Łódź  Żółć")).toBe("lodz zolc");
});
