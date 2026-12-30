import { randomUUID } from "node:crypto";
import { type Database, json, type Queries } from "database";
import { say } from "language";
import type { Photo, Species } from "../garden/catalogue";
import { placeAmong, problemsOf, type SpeciesDraft, tidied, valuesOf } from "../garden/speciesDraft";
import { speciesFrom, type SpeciesRow } from "./species";
import type { StarterValues } from "./starterSpecies";

export interface ManagedSpecies {
  species: Species;
  /** Another one when anything about the Species has changed. */
  version: string;
  /** It came with the system, so its starter settings can be restored. */
  starter: boolean;
  changed: { by: string; at: string } | null;
}

export class SpeciesRefused extends Error {
  constructor(readonly status: 400 | 404 | 409 | 412, message: string, readonly fields: Record<string, string> = {}) { super(message); }
}

type FetchPhoto = (page: string) => Promise<Photo>;
export interface SpeciesDesk {
  all(): Promise<ManagedSpecies[]>;
  add(draft: SpeciesDraft, by: string, fetchPhoto: FetchPhoto): Promise<ManagedSpecies>;
  /** Refused when the Species is no longer the one that the admin saw. */
  save(id: string, version: string, draft: SpeciesDraft, by: string, fetchPhoto: FetchPhoto): Promise<ManagedSpecies>;
  hide(id: string, version: string, hidden: boolean, by: string): Promise<ManagedSpecies>;
  /** Forgets the last change too, so that later corrections of the system reach the Species again. */
  restore(id: string, version: string): Promise<ManagedSpecies>;
}

type Row = SpeciesRow & { position: number; starter: StarterValues | null; changed_by: string | null; changed_at: string | null; version: string };
const COLUMNS = ["name_pl", "name_en", "latin", "form", "spread", "height", "light", "evergreen", "bloom_from", "bloom_to", "bloom_colour", "leaf_colour", "autumn_colour", "words", "look", "care", "description", "photo"] as const satisfies (keyof StarterValues)[];
const GIVEN = `SELECT ${COLUMNS.join(", ")} FROM jsonb_populate_record(NULL::species, $1::jsonb)`;
// The place in the list changes when other Species come, which is no change of this one.
const ROWS = "SELECT s.*, md5((to_jsonb(s) - 'position')::text) AS version FROM species s ORDER BY position, id";
const STEP = 10;

const managed = (row: Row): ManagedSpecies => ({ species: speciesFrom(row), version: row.version, starter: row.starter !== null, changed: row.changed_at ? { by: row.changed_by ?? "", at: row.changed_at } : null });
const refuse = (status: 400 | 409, fields: Record<string, string>) => new SpeciesRefused(status, say("Popraw zaznaczone pola.", "Correct the marked fields."), fields);

export function speciesDesk(db: Database): SpeciesDesk {
  const rowsOf = (on: Pick<Queries, "all">) => on.all<Row>(ROWS);
  const alone = <T,>(work: (on: Queries) => Promise<T>) => db.together(work, { lock: "species" });

  function pick(rows: Row[], id: string, version: string): Row {
    const row = rows.find((r) => r.id === id);
    if (!row) throw new SpeciesRefused(404, say("Nie ma takiego gatunku.", "There is no such species."));
    if (row.version !== version) throw new SpeciesRefused(412, row.changed_by
      ? say(`Ten gatunek ma już nowszą zmianę. Ostatnio zmienił go administrator: ${row.changed_by}.`, `This species has a newer change already. The last admin who changed it: ${row.changed_by}.`)
      : say("Ten gatunek ma już nowszą zmianę: przywrócono ustawienia startowe.", "This species has a newer change already: its starter settings were restored."));
    return row;
  }

  /** Refuses names that lead elsewhere, and gives the position. The place of a Species that may stay where it is does not change. */
  async function place(on: Queries, rows: Row[], id: string, values: Pick<StarterValues, "name_pl" | "name_en" | "latin" | "words">): Promise<number> {
    const same = await on.one<Row>("SELECT name_pl, name_en FROM species WHERE lower(latin) = lower($1) AND id <> $2", [values.latin, id]);
    if (same) throw refuse(409, { latin: say(`Tę nazwę łacińską ma już gatunek „${same.name_pl}”.`, `The species “${same.name_en}” already has this Latin name.`) });
    const others = rows.filter((r) => r.id !== id);
    const found = placeAmong(others.map(speciesFrom), { name: { pl: values.name_pl, en: values.name_en }, words: values.words });
    if ("problems" in found) throw refuse(409, found.problems);
    const now = rows.find((r) => r.id === id);
    const index = now ? rows.indexOf(now) : others.length;
    if (now && index >= found.from && index <= found.to) return now.position;
    const at = Math.min(Math.max(index, found.from), found.to);
    const [before, after] = [others[at - 1]?.position ?? 0, others[at]?.position];
    if (after === undefined) return before + STEP;
    if (after - before > 1) return Math.floor((before + after) / 2);
    await on.run("UPDATE species SET position = position + $1 WHERE id = ANY($2)", [STEP, others.slice(at).map((r) => r.id)]);
    return before + STEP / 2;
  }

  const reread = async (on: Queries, id: string) => managed((await rowsOf(on)).find((r) => r.id === id)!);

  function checked(draft: SpeciesDraft): SpeciesDraft {
    const tidy = tidied(draft);
    const problems = problemsOf(tidy);
    if (Object.keys(problems).length) throw refuse(400, problems);
    return tidy;
  }

  async function photoOf(page: string | null, now: Photo | null, fetchPhoto: FetchPhoto): Promise<Photo | null> {
    if (page === null || page === now?.page) return page === null ? null : now;
    return fetchPhoto(page).catch((error: unknown) => { throw refuse(400, { photo: error instanceof Error ? error.message : String(error) }); });
  }

  return {
    all: async () => (await rowsOf(db)).map(managed),
    async add(draft, by, fetchPhoto) {
      const tidy = checked(draft);
      const photo = await photoOf(tidy.photo, null, fetchPhoto);
      const values = valuesOf(tidy, null);
      return alone(async (on) => {
        const id = `own-${randomUUID()}`;
        const position = await place(on, await rowsOf(on), id, values);
        await on.run(`INSERT INTO species (id, position, changed_by, changed_at, ${COLUMNS.join(", ")}) SELECT $2, $3, $4, now(), given.* FROM (${GIVEN}) AS given`, [json({ ...values, photo }), id, position, by]);
        return reread(on, id);
      });
    },
    async save(id, version, draft, by, fetchPhoto) {
      const tidy = checked(draft);
      // Before the lock, because Wikimedia may take many seconds. The version is checked again inside.
      const photo = await photoOf(tidy.photo, pick(await rowsOf(db), id, version).photo, fetchPhoto);
      return alone(async (on) => {
        const rows = await rowsOf(on);
        const values = valuesOf(tidy, speciesFrom(pick(rows, id, version)));
        const position = await place(on, rows, id, values);
        await on.run(`UPDATE species SET (${COLUMNS.join(", ")}) = (${GIVEN}), position = $3, changed_by = $4, changed_at = now() WHERE id = $2`, [json({ ...values, photo }), id, position, by]);
        return reread(on, id);
      });
    },
    hide: (id, version, hidden, by) => alone(async (on) => {
      pick(await rowsOf(on), id, version);
      await on.run("UPDATE species SET hidden = $2, changed_by = $3, changed_at = now() WHERE id = $1", [id, hidden, by]);
      return reread(on, id);
    }),
    restore: (id, version) => alone(async (on) => {
      const rows = await rowsOf(on);
      const { starter } = pick(rows, id, version);
      if (!starter) throw new SpeciesRefused(409, say("Ten gatunek dodał administrator, więc nie ma ustawień startowych.", "An admin added this species, so it has no starter settings."));
      const position = await place(on, rows, id, starter).catch((error: unknown) => {
        throw error instanceof SpeciesRefused ? new SpeciesRefused(409, say(`Nie można przywrócić ustawień startowych. ${Object.values(error.fields)[0]}`, `The starter settings cannot be restored. ${Object.values(error.fields)[0]}`)) : error;
      });
      await on.run(`UPDATE species SET (${COLUMNS.join(", ")}) = (${GIVEN}), position = $3, hidden = false, changed_by = NULL, changed_at = NULL WHERE id = $2`, [json(starter), id, position]);
      return reread(on, id);
    }),
  };
}
