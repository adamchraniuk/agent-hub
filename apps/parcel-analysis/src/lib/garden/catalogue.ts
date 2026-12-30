import type { Both } from "language";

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

/** Only for a browser, where one page has one list. A server serves many people at once and uses `withSpecies`. */
export const showSpecies = (species: Species[] | null) => { ofPage = species; };

/** The Species that this page, or this request on a server, got from the database. Narrower names stand first. */
export function knownSpecies(): Species[] {
  const species = shared[KNOWN]?.getStore() ?? ofPage;
  if (!species) throw new Error("Species were used before they were read from the database.");
  return species;
}

/** Letters after the beginning of a word that still make the same word: "róża" and "róże", but not "rose" and "rosemary". */
const ENDING = 3;

/** Names from the model carry varieties, such as "Hortensja bukietowa 'Limelight'". */
export function recognises(beginnings: string[][], name: string): boolean {
  const words = name.toLowerCase().replace(/\s['‘„"].*$/u, "").split(/\s+/);
  return beginnings.some((all) => all.every((start) => words.some((w) => w.startsWith(start) && w.length - start.length <= ENDING)));
}

/** The first entry that fits wins, so narrower names stand first. */
export const speciesOf = (name: string): Species | null => knownSpecies().find((s) => recognises(s.words, name)) ?? null;

export const speciesById = (id: string): Species | null => knownSpecies().find((s) => s.id === id) ?? null;
