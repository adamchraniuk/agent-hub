import type { Both } from "language";
import type { Plant } from "../types";

export type Form = "tree" | "shrub" | "perennial" | "grass";
export type Light = "sun" | "half" | "shade";

/** The Shape that builds the Look of a Species, and its settings. */
export interface Shaped {
  shape: string;
  settings: Record<string, number | string | boolean>;
}

/** "disputed" means that one good source warns and another says it is harmless. Only "no" may be shown as safe. */
export type Poisonous = "yes" | "no" | "disputed" | "unknown";

/** What is null is not known. */
export interface Care {
  /** Every soil, reaction and moisture the plant grows well in. */
  soil: ("sand" | "loam" | "clay" | "chalk" | "humus")[] | null;
  ph: ("acid" | "neutral" | "alkaline")[] | null;
  moisture: ("dry" | "medium" | "wet")[] | null;
  /** In general words, without doses. */
  feeding: Both | null;
  pruning: Both | null;
  /** The lowest temperature it survives, in °C. */
  hardiness: number | null;
  poisonous: { people: Poisonous; pets: Poisonous; note?: Both };
  /** Only on the server and on the admin's screen. */
  sources?: { title: string; url: string }[];
}

export interface Photo {
  path: string;
  author: string;
  license: string;
  page: string;
}

export interface Species {
  id: string;
  name: Both;
  latin: string;
  form: Form;
  /** Sizes are those of grown plants, in metres. */
  spread: number;
  height: number;
  /** Every light the plant grows well in. */
  light: Light[];
  evergreen?: boolean;
  /** First and last month of flowering in Poland, and the colour. */
  bloom?: [number, number, string];
  leaf: string;
  autumn?: string;
  /** Beginnings of words that all stand in the name of the plant, in either language. */
  words: string[][];
  look?: Shaped;
  care?: Care;
  /** For an image model, in English. */
  description?: string;
  photo?: Photo;
  /** Nobody can choose it any more, but gardens planted with it still show it. */
  hidden?: boolean;
}

// Next.js puts a copy of this module into each bundle, and all of them must see one list.
export const KNOWN = Symbol.for("parcel-analysis.species");
const shared = globalThis as { [KNOWN]?: { getStore(): Species[] | undefined } };
let ofPage: Species[] | null = null;

/** Only for a browser, where one page has one list. A server serves many people at once and uses `withCatalogue`. */
export const showSpecies = (species: Species[] | null) => { ofPage = species; };

/** The Species that this page, or this request on a server, got from the database. Narrower names stand first. */
export function knownSpecies(): Species[] {
  const species = shared[KNOWN]?.getStore() ?? ofPage;
  if (!species) throw new Error("Species were used before they were read from the database.");
  return species;
}

/** Letters after the beginning of a word that still make the same word: "róża" and "róże", but not "rose" and "rosemary". */
const ENDING = 3;
const begins = (start: string) => (word: string) => word.startsWith(start) && word.length - start.length <= ENDING;

/** A plant, or only its name. */
export type Named = string | Pick<Plant, "name" | "species">;

/** Names from the model carry varieties, such as "Hortensja bukietowa 'Limelight'". */
export function recognises(beginnings: string[][], name: string): boolean {
  const words = name.toLowerCase().replace(/\s['‘„"].*$/u, "").split(/\s+/);
  return beginnings.some((all) => all.every((start) => words.some(begins(start))));
}

/** The first entry that fits wins, so narrower names stand first. */
export const speciesOf = (plant: Named): Species | null =>
  (typeof plant === "string" || !plant.species ? null : speciesById(plant.species)) ?? knownSpecies().find((s) => recognises(s.words, typeof plant === "string" ? plant : plant.name)) ?? null;

const wordsIn = (text: string) => text.toLowerCase().match(/[\p{L}-]+/gu) ?? [];
/** One word in two inflected forms, such as "róża" and "róże". */
function sameWord(a: string, b: string): boolean {
  let n = 0;
  while (n < a.length && a[n] === b[n]) n++;
  return n >= Math.min(3, a.length) && Math.max(a.length, b.length) - n <= ENDING;
}
/** Whether every word of the text is a word of the name of this Species. */
export function namesWholly(text: string, species: Species): boolean {
  const own = [...wordsIn(species.name.pl), ...wordsIn(species.name.en)];
  return wordsIn(text).every((w) => own.some((o) => sameWord(w, o)));
}

/** A plant without an id was only named. "Christmas rose" has a word of our rose, but it is another plant, and poisonous. */
export function isCertain(plant: Pick<Plant, "name" | "species">): boolean {
  if (plant.species && speciesById(plant.species)) return true;
  const words = wordsIn(plant.name.replace(/\s['‘„"].*$/u, ""));
  const species = speciesOf(plant);
  return !!species && [species.name.pl, species.name.en].map(wordsIn).some((own) => own.length === words.length && own.every((o, i) => sameWord(words[i]!, o)));
}

/** A warning holds also for a plant that is only like the Species. That a plant is harmless does not. */
export function poisonOf(plant: Pick<Plant, "name" | "species">, whom: "children" | "pets"): Poisonous {
  const answer = speciesOf(plant)?.care?.poisonous[whom === "pets" ? "pets" : "people"] ?? "unknown";
  return answer === "no" && !isCertain(plant) ? "unknown" : answer;
}

export const speciesById = (id: string): Species | null => knownSpecies().find((s) => s.id === id) ?? null;

/** Words that many names share, so alone they name no Species. */
const COMMON = ["tree", "grass"];
/** Every Species that a text may be about: "hortensja" alone means all hydrangeas. */
export function speciesIn(text: string): Species[] {
  const words = text.toLowerCase().match(/\p{L}[\p{L}-]*/gu) ?? [];
  return knownSpecies().filter((s) => {
    const kinds = [s.name.pl.split(" ")[0]!, s.name.en.split(" ").at(-1)!].map((w) => w.toLowerCase()).filter((w) => !COMMON.includes(w));
    return s.words.some((all) => all.every((start) => words.some(begins(start))) || all.some((start) => kinds.some((k) => k.startsWith(start)) && words.some(begins(start))));
  });
}
