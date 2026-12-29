import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";

/** The top folder of the repository. Looked up from where the program runs, because a bundled app no longer knows where its code was. */
export function rootFolder(from = process.cwd()): string {
  for (let folder = from; ; folder = dirname(folder)) {
    if (existsSync(join(folder, "bun.lock"))) return folder;
    if (folder === dirname(folder)) return from;
  }
}

export const addressFile = () => join(/* turbopackIgnore: true */ rootFolder(), ".local", "database.url");

/** DATABASE_URL, or the database that `bun run start` keeps on this computer. */
export function databaseUrl(env: Record<string, string | undefined> = process.env): string {
  const given = env.DATABASE_URL?.trim();
  if (given) return given;
  try {
    return readFileSync(/* turbopackIgnore: true */ addressFile(), "utf8").trim();
  } catch {
    throw new Error("Nie ma adresu bazy danych. Uruchom system poleceniem „bun run start”, samą bazę poleceniem „bun run database” albo ustaw DATABASE_URL.");
  }
}
