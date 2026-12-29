import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { Project } from "../project";

/** Storage behind a small interface, so that another store can replace it. */
export interface ProjectStore {
  get(parcelId: string): Project | null;
  put(project: Project): void;
}

export function sqliteStore(path: string): ProjectStore {
  if (path !== ":memory:") mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec("PRAGMA busy_timeout = 3000; CREATE TABLE IF NOT EXISTS projects (parcel_id TEXT PRIMARY KEY, data TEXT NOT NULL, updated_at TEXT NOT NULL)");
  return {
    get(parcelId) {
      const row = db.prepare("SELECT data FROM projects WHERE parcel_id = ?").get(parcelId) as { data: string } | undefined;
      return row ? (JSON.parse(row.data) as Project) : null;
    },
    put(project) {
      db.prepare("INSERT INTO projects VALUES (?, ?, ?) ON CONFLICT(parcel_id) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at")
        .run(project.parcelId, JSON.stringify(project), new Date().toISOString());
    },
  };
}

const holder = globalThis as { parcelStore?: ProjectStore };
export const store = () => (holder.parcelStore ??= sqliteStore(process.env.DB_PATH || join(process.cwd(), ".local", "projects.sqlite")));
