import { expect, test } from "bun:test";
import { checkTranslation } from "./checks.ts";
import type { Glossary } from "./prompt.ts";

const glossary: Glossary = {
  keep: ["Intrano Knowledge"],
  translate: [{ pl: "baza wiedzy", en: "knowledge base" }],
};

test("a faithful translation has no warnings, even with other separators and leading zeros", () => {
  const source = "Biuro jest otwarte od 09:00 do 17:30, budżet to 10 000 zł (1,5%).";
  const translation = "The office is open from 9:00 to 17:30, the budget is PLN 10,000 (1.5%).";
  expect(checkTranslation(source, translation, "en", glossary)).toEqual([]);
});

test("a changed or dropped number is reported", () => {
  const warnings = checkTranslation("Termin: 14 dni, 2 razy.", "Deadline: 30 days, twice.", "en", glossary);
  expect(warnings).toEqual([
    { kind: "number", value: "14" },
    { kind: "number", value: "2" },
  ]);
});

test("a repeated number must appear as many times as in the source", () => {
  expect(checkTranslation("5 osób i 5 sal", "5 people and five rooms", "en", glossary)).toEqual([
    { kind: "number", value: "5" },
  ]);
});

test("URLs and e-mails must survive exactly; digits inside them are not counted twice", () => {
  const source = "Zobacz https://example.com/a/2026. lub napisz na hr@example.com.";
  expect(checkTranslation(source, "See https://example.com/a/2026 or write to hr@example.com.", "en", glossary)).toEqual([]);
  expect(checkTranslation(source, "See https://example.com/a or write to hr@example.org.", "en", glossary)).toEqual([
    { kind: "url", value: "https://example.com/a/2026" },
    { kind: "email", value: "hr@example.com" },
  ]);
});

test("a name to keep must stay untranslated", () => {
  expect(checkTranslation("Otwórz Intrano Knowledge.", "Open Intrano Wiedza.", "en", glossary)).toEqual([
    { kind: "term", value: "Intrano Knowledge" },
  ]);
});

test("a fixed term is checked into English only", () => {
  expect(checkTranslation("Nasza baza wiedzy rośnie.", "Our wiki grows.", "en", glossary)).toEqual([
    { kind: "term", value: "knowledge base" },
  ]);
  expect(checkTranslation("Our knowledge base grows.", "Nasza wiki rośnie.", "pl", glossary)).toEqual([]);
});

test("12-hour times match their 24-hour translation in both directions", () => {
  expect(checkTranslation("Read it before 5 PM.", "Przeczytaj przed godziną 17:00.", "pl", glossary)).toEqual([]);
  expect(checkTranslation("Start at 9:30 a.m.", "Początek o 9:30.", "pl", glossary)).toEqual([]);
  expect(checkTranslation("Do 12 AM.", "Do 0:00.", "pl", glossary)).toEqual([]);
  expect(checkTranslation("Spotkanie o 17:30.", "Meeting at 5:30 PM.", "en", glossary)).toEqual([]);
  expect(checkTranslation("Read it before 5 PM.", "Przeczytaj przed 15:00.", "pl", glossary)).toEqual([
    { kind: "number", value: "17" },
  ]);
});

test("full hours and ranges match between the 12-hour and the 24-hour clock", () => {
  const pairs: [string, string, "pl" | "en"][] = [
    ["Spotkanie o 17:00.", "Meeting at 5 PM.", "en"],
    ["Spotkanie o 17.00.", "Meeting at 5 PM.", "en"],
    ["Open from 2 to 5 PM.", "Otwarte od 14:00 do 17:00.", "pl"],
    ["Open 11 AM to 2 PM.", "Otwarte 11:00–14:00.", "pl"],
    ["Open 11 to 2 PM.", "Otwarte 11:00–14:00.", "pl"],
    ["Open 9:30–11 a.m.", "Otwarte 9:30–11:00.", "pl"],
  ];
  for (const [source, translation, target] of pairs) {
    expect(checkTranslation(source, translation, target, glossary)).toEqual([]);
  }
  expect(checkTranslation("Open from 2 to 5 PM.", "Otwarte od 2 do 17.", "pl", glossary)).toEqual([
    { kind: "number", value: "14" },
  ]);
});

test("zeros after a decimal separator count, thousands may change their separator", () => {
  expect(checkTranslation("Wzrost o 1,05%.", "Growth of 1.5%.", "en", glossary)).toEqual([{ kind: "number", value: "05" }]);
  expect(checkTranslation("Wzrost o 1,05%.", "Growth of 1.05%.", "en", glossary)).toEqual([]);
  expect(checkTranslation("Koszt 1 050 zł.", "Cost: PLN 1,050.", "en", glossary)).toEqual([]);
  expect(checkTranslation("Termin 31.03.2027.", "Due 31/3/2027.", "en", glossary)).toEqual([]);
});

test("a URL ends at typographic quotes", () => {
  expect(checkTranslation("Zobacz „https://example.com/a”.", 'See "https://example.com/a".', "en", glossary)).toEqual([]);
});

test("links without a scheme are protected too", () => {
  expect(checkTranslation("Zobacz www.firma.pl/regulamn", "See www.firma.pl/regulamin", "en", glossary)).toEqual([
    { kind: "url", value: "www.firma.pl/regulamn" },
  ]);
  expect(checkTranslation("Zobacz firma.pl/a1.", "See firma.pl/a2.", "en", glossary)).toEqual([
    { kind: "url", value: "firma.pl/a1" },
  ]);
  expect(checkTranslation("Przychody i/lub koszty", "Income and/or costs", "en", glossary)).toEqual([]);
});
