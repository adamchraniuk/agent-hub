import type { Database } from "database";
import { testDatabase } from "database/testing";
import { openUsageDatabase, useUsageDatabase } from "model-usage";
import { HubStore, openHubDatabase } from "../lib/store/db";

let db: Promise<Database> | undefined;
export const hubDatabase = () => (db ??= testDatabase().then((url) => {
  useUsageDatabase(usage = openUsageDatabase(url));
  return openHubDatabase(url);
}));
let usage: Database;
export const usageRows = () => usage.all<Record<string, unknown>>("SELECT * FROM calls ORDER BY at");

/** A store with nothing in it. The tests of one run share its database. */
export async function emptyStore(): Promise<HubStore> {
  const open = await hubDatabase();
  await open.run("TRUNCATE conversations, messages, runs, skills, skill_versions, artifacts, artifact_versions RESTART IDENTITY");
  await usage.run("TRUNCATE calls");
  return new HubStore(open);
}
