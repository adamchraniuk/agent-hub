import type { Database } from "database";
import { testDatabase } from "database/testing";
import { openParcelDatabase, projectStore } from "@/lib/server/store";

let db: Promise<Database> | undefined;

/** A store with nothing in it. The tests of one run share its database. */
export async function emptyStore() {
  const open = await (db ??= testDatabase().then(openParcelDatabase));
  await open.run("TRUNCATE projects");
  return projectStore(open);
}
