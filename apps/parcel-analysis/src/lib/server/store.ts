import { randomUUID } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import type { Identity } from "auth-client";
import { type Database, json, openDatabase } from "database";
import { say } from "language";
import type { Project } from "../project";
import { type SpeciesDesk, speciesDesk } from "./manageSpecies";
import { PERENNIAL_LOOKS } from "./perennialLooks";
import { knowingPieces, type PieceStore, pieceStore } from "./pieces";
import { POLISHED_SPECIES } from "./polishedSpecies";
import { knowing, type SpeciesStore, speciesStore } from "./species";
import { FIRST_CARE } from "./starterCare";
import { FIRST_LOOKS } from "./starterLooks";
import { FIRST_PIECES } from "./starterPieces";
import { SHRUB_LOOKS } from "./starterShrubLooks";
import { STARTER_SPECIES } from "./starterSpecies";
import { TREE_LOOKS } from "./starterTreeLooks";

export class TooManyProjects extends Error {}
const mostProjects = () => Number(/^[1-9]\d{0,5}$/.exec(process.env.MAX_PROJECTS?.trim() ?? "")?.[0] ?? 100);

/** Storage behind a small interface, so that another store can replace it. */
export interface ProjectStore {
  /** The same for everybody. */
  species: SpeciesStore;
  /** The same for everybody. */
  pieces: PieceStore;
  /** For admins. */
  desk: SpeciesDesk;
  get(owner: string, parcelId: string): Promise<Project | null>;
  /** The plots of each site of this person that has the plot, but not as its main one. */
  sitesWith(owner: string, parcelId: string): Promise<string[][]>;
  /** The projects of this person that have variants, the last saved first. */
  designed(owner: string): Promise<{ project: Project; savedAt: string }[]>;
  /** All projects of this person, the last saved first. */
  all(owner: string): Promise<{ project: Project; savedAt: string }[]>;
  /** A project that is still `untouched` takes no place. Saves what `next` makes of the project as it is now. Nothing else can change the project in between, so a check inside `next` holds. */
  change(owner: string, parcelId: string, next: (now: Project | null) => Project, untouched?: Project): Promise<Project>;
  /** Gives an account what its person made as a guest, and an admin what is older than the accounts. */
  adopt(who: Pick<Identity, "id" | "role" | "guests">): Promise<void>;
}

/** The owner of projects from before the accounts. */
const NOBODY = "";
type Row = { parcel_id: string; data: Project; updated_at: string };

export const MIGRATIONS = [
  "CREATE TABLE projects (owner TEXT NOT NULL, parcel_id TEXT NOT NULL, data JSONB NOT NULL, updated_at TIMESTAMPTZ NOT NULL, PRIMARY KEY (owner, parcel_id))",
  STARTER_SPECIES,
  FIRST_LOOKS,
  FIRST_CARE,
  SHRUB_LOOKS,
  TREE_LOOKS,
  PERENNIAL_LOOKS,
  POLISHED_SPECIES,
  FIRST_PIECES,
];
export const openParcelDatabase = (url?: string) => openDatabase({ schema: "parcel", migrations: MIGRATIONS, url });

export function projectStore(db: Database): ProjectStore {
  const save = (on: Pick<Database, "run">, owner: string, { parcel_id, data, updated_at }: Row) =>
    on.run("INSERT INTO projects VALUES ($1, $2, $3, $4) ON CONFLICT (owner, parcel_id) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at", [owner, parcel_id, json(data), updated_at]);
  const find = async (on: Pick<Database, "one">, owner: string, parcelId: string) =>
    (await on.one<{ data: Project }>("SELECT data FROM projects WHERE owner = $1 AND parcel_id = $2", [owner, parcelId]))?.data ?? null;

  /** Of two projects of one plot the newer one is shown. The other stays in the database under the earlier owner. */
  const move = (from: string, to: string) => db.together(async (inside) => {
    const of = (owner: string) => inside.all<Row>("SELECT parcel_id, data, updated_at FROM projects WHERE owner = $1", [owner]);
    const has = new Map((await of(to)).map((row) => [row.parcel_id, row]));
    for (const row of await of(from)) {
      const mine = has.get(row.parcel_id);
      if (mine && mine.updated_at >= row.updated_at) continue;
      await save(inside, to, row);
      if (mine) await save(inside, from, mine);
      else await inside.run("DELETE FROM projects WHERE owner = $1 AND parcel_id = $2", [from, row.parcel_id]);
    }
  }, { lock: [from, to] });

  const listed = async (owner: string, more = "") => (await db.all<Pick<Row, "data" | "updated_at">>(`SELECT data, updated_at FROM projects WHERE owner = $1 ${more} ORDER BY updated_at DESC, parcel_id`, [owner])).map(({ data, updated_at }) => ({ project: data, savedAt: updated_at }));

  return {
    species: speciesStore(db),
    pieces: pieceStore(db),
    desk: speciesDesk(db),
    get: (owner, parcelId) => find(db, owner, parcelId),
    sitesWith: async (owner, parcelId) => (await db.all<{ plots: string[] }>("SELECT data->'plots' AS plots FROM projects WHERE owner = $1 AND parcel_id <> $2 AND data->'plots' @> to_jsonb($2::text) ORDER BY updated_at DESC LIMIT 3", [owner, parcelId])).map((row) => row.plots),
    designed: (owner) => listed(owner, "AND jsonb_array_length(data->'variants') > 0"),
    all: (owner) => listed(owner),
    change: (owner, parcelId, next, untouched) => db.together(async (inside) => {
      const before = await find(inside, owner, parcelId);
      const project = next(before);
      if (!before) {
        if (isDeepStrictEqual(project, untouched)) return project;
        const has = await inside.one<{ count: string }>("SELECT count(*) AS count FROM projects WHERE owner = $1", [owner]);
        const most = mostProjects();
        if (Number(has?.count) >= most) throw new TooManyProjects(say(`Masz już projekty ${most} działek i więcej się nie zmieści. Pracuj na jednej z nich albo poproś administratora o większy limit.`, `You already have projects of ${most} plots, and there is no room for more. Work on one of them or ask the administrator for a higher limit.`));
      }
      const saved = { ...project, version: randomUUID() };
      await save(inside, owner, { parcel_id: parcelId, data: saved, updated_at: new Date().toISOString() });
      return saved;
    }, { lock: owner }),
    async adopt({ id, role, guests }) {
      const from = [...guests, ...(role === "admin" ? [NOBODY] : [])].filter((owner) => owner !== id);
      if (!from.length) return;
      // Asked at every request, so it takes no lock when nothing is left to move.
      const movable = await db.all<{ owner: string }>("SELECT DISTINCT a.owner FROM projects a WHERE a.owner = ANY($1) AND NOT EXISTS (SELECT 1 FROM projects b WHERE b.owner = $2 AND b.parcel_id = a.parcel_id AND b.updated_at >= a.updated_at)", [from, id]);
      for (const { owner } of movable) await move(owner, id);
    },
  };
}

const holder = globalThis as { parcelStore?: ProjectStore };
export const store = () => (holder.parcelStore ??= projectStore(openParcelDatabase()));

/** Reads the Species and the Pieces anew, so a change made by another program counts from the next request on. */
export const withCatalogue = async <T>(work: () => Promise<T>): Promise<T> => {
  const [species, pieces] = await Promise.all([store().species.all(), store().pieces.all()]);
  return knowing(species, () => knowingPieces(pieces, work));
};
