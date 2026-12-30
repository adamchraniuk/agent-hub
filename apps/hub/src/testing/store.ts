import type { Database } from "database";
import { testDatabase } from "database/testing";
import { HubStore, openHubDatabase } from "../lib/store/db";

let db: Promise<Database> | undefined;
export const hubDatabase = () => (db ??= testDatabase().then(openHubDatabase));

/** A store with nothing in it. The tests of one run share its database. */
export async function emptyStore(): Promise<HubStore> {
  const open = await hubDatabase();
  await open.run("TRUNCATE conversations, messages, runs, skills, skill_versions, artifacts, artifact_versions RESTART IDENTITY");
  return new HubStore(open);
}
