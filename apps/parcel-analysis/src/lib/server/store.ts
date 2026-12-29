import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { Identity } from "auth-client";
import type { Project } from "../project";

/** Storage behind a small interface, so that another store can replace it. */
export interface ProjectStore {
  get(owner: string, parcelId: string): Project | null;
  put(owner: string, project: Project): void;
  /** Gives an account what its person made as a guest, and an admin what is older than the accounts. */
  adopt(who: Pick<Identity, "id" | "role" | "guests">): void;
}

/** The owner of projects from before the accounts. */
const NOBODY = "";
type Row = { parcel_id: string; data: string; updated_at: string };

export function sqliteStore(path: string): ProjectStore {
  if (path !== ":memory:") mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec("PRAGMA busy_timeout = 3000");
  const together = (work: () => void) => {
    db.exec("BEGIN IMMEDIATE");
    try {
      work();
      db.exec("COMMIT");
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
  };
  together(() => {
    const columns = db.prepare("SELECT name FROM pragma_table_info('projects')").all().map((c) => c.name);
    const old = columns.length > 0 && !columns.includes("owner");
    if (old) db.exec("ALTER TABLE projects RENAME TO projects_before_accounts");
    db.exec("CREATE TABLE IF NOT EXISTS projects (owner TEXT NOT NULL, parcel_id TEXT NOT NULL, data TEXT NOT NULL, updated_at TEXT NOT NULL, PRIMARY KEY (owner, parcel_id))");
    if (old) db.exec(`INSERT INTO projects SELECT '${NOBODY}', parcel_id, data, updated_at FROM projects_before_accounts; DROP TABLE projects_before_accounts`);
  });

  const of = (owner: string) => db.prepare("SELECT parcel_id, data, updated_at FROM projects WHERE owner = ?").all(owner) as Row[];
  const save = (owner: string, { parcel_id, data, updated_at }: Row) =>
    db.prepare("INSERT INTO projects VALUES (?, ?, ?, ?) ON CONFLICT(owner, parcel_id) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at").run(owner, parcel_id, data, updated_at);

  /** Asked at every request, so it must not lock the database when nothing is left to move. */
  const movable = db.prepare("SELECT 1 FROM projects AS a WHERE a.owner = ?1 AND NOT EXISTS (SELECT 1 FROM projects AS b WHERE b.owner = ?2 AND b.parcel_id = a.parcel_id AND b.updated_at >= a.updated_at) LIMIT 1");

  /** Of two projects of one plot the newer one is shown. The other stays in the database under the earlier owner. */
  const move = (from: string, to: string) => together(() => {
    const has = new Map(of(to).map((row) => [row.parcel_id, row]));
    for (const row of of(from)) {
      const mine = has.get(row.parcel_id);
      if (mine && mine.updated_at >= row.updated_at) continue;
      save(to, row);
      if (mine) save(from, mine);
      else db.prepare("DELETE FROM projects WHERE owner = ? AND parcel_id = ?").run(from, row.parcel_id);
    }
  });

  return {
    get(owner, parcelId) {
      const row = db.prepare("SELECT data FROM projects WHERE owner = ? AND parcel_id = ?").get(owner, parcelId) as { data: string } | undefined;
      return row ? (JSON.parse(row.data) as Project) : null;
    },
    put: (owner, project) => void save(owner, { parcel_id: project.parcelId, data: JSON.stringify(project), updated_at: new Date().toISOString() }),
    adopt({ id, role, guests }) {
      for (const from of [...guests, ...(role === "admin" ? [NOBODY] : [])])
        if (from !== id && movable.get(from, id)) move(from, id);
    },
  };
}

const holder = globalThis as { parcelStore?: ProjectStore };
export const store = () => (holder.parcelStore ??= sqliteStore(process.env.DB_PATH || join(process.cwd(), ".local", "projects.sqlite")));
