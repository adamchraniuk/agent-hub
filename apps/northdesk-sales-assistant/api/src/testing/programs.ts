import { onTestFinished } from "bun:test";
import type { Database } from "database";
import { testDatabase } from "database/testing";
import { openNorthdeskDatabase } from "../core/database.ts";

/** An empty database for the test that calls it, and a way to come to it as one more program, with connections of its own. */
export async function sharedDatabase(): Promise<() => Database> {
  const opened: Database[] = [];
  onTestFinished(async () => { await Promise.all(opened.map((database) => database.close())); });
  const url = await testDatabase();
  return () => {
    const database = openNorthdeskDatabase(url);
    opened.push(database);
    return database;
  };
}
