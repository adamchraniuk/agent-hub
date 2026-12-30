import { AsyncLocalStorage } from "node:async_hooks";
import type { Queries } from "database";
import { KNOWN, type Species } from "../garden/catalogue";
import type { StarterValues } from "./starterSpecies";

export type SpeciesRow = StarterValues & { id: string; hidden: boolean };

export interface SpeciesStore {
  /** Hidden ones too, because old gardens show them. */
  all(): Promise<Species[]>;
}

export const speciesFrom = (row: SpeciesRow): Species => ({
  id: row.id,
  name: { pl: row.name_pl, en: row.name_en },
  latin: row.latin,
  form: row.form,
  spread: row.spread,
  height: row.height,
  light: row.light,
  evergreen: row.evergreen,
  bloom: row.bloom_from && row.bloom_to && row.bloom_colour ? [row.bloom_from, row.bloom_to, row.bloom_colour] : undefined,
  leaf: row.leaf_colour,
  autumn: row.autumn_colour ?? undefined,
  words: row.words,
  look: row.look ?? undefined,
  care: row.care ?? undefined,
  description: row.description ?? undefined,
  photo: row.photo ?? undefined,
  hidden: row.hidden,
});

export const speciesStore = (db: Pick<Queries, "all">): SpeciesStore => ({
  all: async () => (await db.all<SpeciesRow>("SELECT id, name_pl, name_en, latin, form, spread, height, light, evergreen, bloom_from, bloom_to, bloom_colour, leaf_colour, autumn_colour, words, look, care, description, photo, hidden FROM species ORDER BY position, id")).map(speciesFrom),
});

/** For everybody: who reads a garden does not need the sources of the care data. */
export const withoutSources = (all: Species[]): Species[] => all.map((s) => ({ ...s, care: s.care && { ...s.care, sources: undefined } }));

const shared = globalThis as typeof globalThis & { [KNOWN]?: AsyncLocalStorage<Species[]> };
const known = (shared[KNOWN] ??= new AsyncLocalStorage<Species[]>());
/** Everything that the work does, also later and in the functions it calls, uses this one list. */
export const knowing = <T>(species: Species[], work: () => T): T => known.run(species, work);
