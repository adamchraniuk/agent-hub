import { expect, test } from "bun:test";
import {
  BARE_NUMBER,
  EXACT,
  fold,
  isAttributeLike,
  isFiller,
  polishStem,
  queryTokens,
  tokenMatch,
  tokens,
} from "./catalogueText.ts";

const one = (text: string) => {
  const [token] = tokens(text);
  if (!token) throw new Error(`no token in ${text}`);
  return token;
};

test("folding lower-cases and strips Polish diacritics, ł included", () => {
  expect(fold("Długopis ŻÓŁTY, taśma Ćma Źle Ąę Ńń Śś")).toBe("dlugopis zolty, tasma cma zle ae nn ss");
});

test("inflected Polish forms share a stem", () => {
  const groups = [
    ["ryza", "ryzy", "ryz", "ryzę"],
    ["papier", "papieru", "papierze"],
    ["segregator", "segregatory", "segregatorów", "segregatora"],
    ["zszywacz", "zszywacza", "zszywaczy", "zszywaczem"],
    ["koperta", "koperty", "kopert", "kopertach", "kopertami"],
    ["toner", "tonera", "tonerów", "tonery"],
    ["czarny", "czarnego", "czarne", "czarnych"],
    ["niebieski", "niebieskie", "niebieskich", "niebieskiej"],
    ["zszywki", "zszywek", "zszywka"],
    ["folia", "folii", "folie"],
  ];
  for (const forms of groups) {
    const stems = new Set(forms.map((form) => polishStem(fold(form))));
    expect([forms[0], [...stems]]).toEqual([forms[0], [polishStem(fold(forms[0] ?? ""))]]);
  }
  expect(polishStem("zszywki")).not.toBe(polishStem("zszywacz"));
});

test("sizes and formats become single exact tokens; centimetres become millimetres", () => {
  expect(tokens("Papier A4 80 g/m2").map((token) => token.forms[0])).toEqual(["papier", "a4", "80g"]);
  expect(tokens("segregator 7,5 cm").map((token) => token.forms[0])).toEqual(["segregator", "75mm"]);
  expect(tokens("Folia 80 mikronów").map((token) => token.forms[0])).toEqual(["folia", "80um"]);
  expect(tokens("zszywki 24/6").map((token) => token.forms[0])).toEqual(["zszywki", "24/6"]);
  expect(tokens("czy macie to w ogóle?").map((token) => token.forms[0])).toEqual(["ogole"]);
});

test("matching: same stem, bare number against a size, formats only exactly, and no shared prefixes", () => {
  expect(tokenMatch(one("segregatory"), one("segregator"))).toBe(EXACT);
  expect(tokenMatch(one("envelopes"), one("envelope"))).toBe(EXACT);
  expect(tokenMatch(one("kalkul"), one("kalkulator"))).toBe(0);
  expect(tokenMatch(one("foliopisy"), one("folia"))).toBe(0);
  expect(tokenMatch(one("linijka"), one("linie"))).toBe(0);
  expect(tokenMatch(one("flamastry"), one("flamastry"))).toBe(EXACT);
  expect(tokenMatch(one("80"), one("80 g"))).toBe(BARE_NUMBER);
  expect(tokenMatch(one("A3"), one("A4"))).toBe(0);
  expect(tokenMatch(one("80 g"), one("80"))).toBe(0);
  expect(tokenMatch(one("A4"), one("A4"))).toBe(EXACT);
  expect(tokenMatch(one("pap"), one("papier"))).toBe(0);
});

test("spellings customers use for formats and copy paper are read as the catalogue writes them", () => {
  expect(tokens("papier A-4").map((token) => token.forms[0])).toEqual(["papier", "a4"]);
  expect(tokens("koperty C 5").map((token) => token.forms[0])).toEqual(["koperty", "c5"]);
  expect(tokens("papier xero").map((token) => token.forms[0])).toEqual(["papier", "ksero"]);
});

test("words after a preposition are marked as a complement", () => {
  const marked = (text: string) => queryTokens(text).map((token) => `${token.forms[0]}${token.complement ? "*" : ""}`);
  expect(marked("etykiety do drukarki etykiet")).toEqual(["etykiety", "drukarki*", "etykiet*"]);
  expect(marked("toner do drukarki")).toEqual(["toner", "drukarki*"]);
  expect(marked("papier A4")).toEqual(["papier", "a4"]);
  expect(marked("do papieru")).toEqual(["papieru"]);
});

test("request, unit and vague words are filler; formats, sizes and colours are attributes", () => {
  for (const word of ["potrzebuję", "sztuk", "pudełek", "ryzy", "duże", "tanie", "biurowe", "please"]) {
    expect([word, isFiller(one(word))]).toEqual([word, true]);
  }
  for (const word of ["papier", "zielony", "toner"]) expect([word, isFiller(one(word))]).toEqual([word, false]);
  for (const word of ["A5", "80 g", "zielony", "czerwone", "black"]) {
    expect([word, isAttributeLike(one(word))]).toEqual([word, true]);
  }
  for (const word of ["30", "toaletowy", "papier"]) expect([word, isAttributeLike(one(word))]).toEqual([word, false]);
});
