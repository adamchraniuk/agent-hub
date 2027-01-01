import { fold } from "./catalogueText.ts";

// The first two digits of the postal codes used inside each city. Every city in data/, the scenarios and the
// samples is here, with the largest Polish cities; for any other city nothing is checked.
const PREFIXES: Record<string, string> = {
  warszawa: "00-04",
  krakow: "30-31",
  lodz: "90-94",
  wroclaw: "50-54",
  poznan: "60-61",
  gdansk: "80",
  szczecin: "70-71",
  bydgoszcz: "85",
  lublin: "20",
  bialystok: "15",
  katowice: "40",
  gdynia: "81",
  sopot: "81",
  czestochowa: "42",
  radom: "26",
  torun: "87",
  wloclawek: "87",
  sosnowiec: "41",
  zabrze: "41",
  bytom: "41",
  chorzow: "41",
  "ruda slaska": "41",
  kielce: "25",
  rzeszow: "35",
  gliwice: "44",
  rybnik: "44",
  olsztyn: "10",
  "bielsko biala": "43",
  tychy: "43",
  "zielona gora": "65",
  opole: "45",
  "gorzow wielkopolski": "66",
  elblag: "82",
  plock: "09",
  walbrzych: "58",
  tarnow: "33",
  "nowy sacz": "33",
  koszalin: "75",
  kalisz: "62",
  legnica: "59",
  zakopane: "34",
};

const ENGLISH_NAMES: Record<string, string> = { warsaw: "warszawa", cracow: "krakow" };

/** "warsaw" and "warszawa" are one city; any other word stays as it is. */
export const polishCityWord = (word: string): string => ENGLISH_NAMES[word] ?? word;

function words(city: string): string[] {
  return fold(city).split(/[^a-z]+/).filter(Boolean).map(polishCityWord);
}

// "Krakowie" or "Łodzi" still names the city, but Radomsko is not Radom: only an ending of a Polish case may differ.
const ENDING = "(a|u|y|i|e|ia|ie|iu|iem|iej|ej|em|ym|im|ach|ami|owi|ze|zie)?";

const inflected = (word: string, name: string): boolean =>
  word === name || new RegExp(`^${name.replace(/[aeioy]$/, "")}${ENDING}$`).test(word);

function rangeOf(city: string): string | undefined {
  const given = words(city);
  const ranges = new Set(
    Object.entries(PREFIXES).flatMap(([name, range]) => {
      const known = words(name);
      return known.length === given.length && known.every((name, index) => inflected(given[index] ?? "", name)) ? [range] : [];
    }),
  );
  return ranges.size === 1 ? [...ranges][0] : undefined;
}

/** The prefix range of a known city, e.g. "00–04" for Warszawa; undefined for a city not in the table. */
export function postalPrefixes(city: string): string | undefined {
  return rangeOf(city)?.replace("-", "–");
}

/** Whether a postal code belongs to the city; undefined when the city is not in the table or the code is not NN-NNN. */
export function postalCodeFitsCity(postalCode: string, city: string): boolean | undefined {
  const range = rangeOf(city);
  const prefix = /^(\d{2})-?\d{3}$/.exec(postalCode.replace(/\s+/g, ""))?.[1];
  if (!range || !prefix) return undefined;
  const [from, to = from] = range.split("-").map(Number) as [number, number?];
  return Number(prefix) >= from && Number(prefix) <= to;
}
