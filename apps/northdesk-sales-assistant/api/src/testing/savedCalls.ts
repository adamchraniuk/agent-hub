import { testDatabase } from "database/testing";
import { openUsageDatabase, useUsageDatabase } from "model-usage";

/** The rows of the model calls until the end of the test, in the order of time. Waits until there are `count` of them. */
export async function savedCalls() {
  const db = openUsageDatabase(await testDatabase());
  useUsageDatabase(db);
  const read = async (columns: string, count: number) => {
    const rows = () => db.all<object>(`SELECT ${columns} FROM calls ORDER BY at`);
    for (let tries = 0; tries < 200 && (await rows()).length < count; tries++) await Bun.sleep(10);
    return rows();
  };
  return Object.assign(read, { [Symbol.asyncDispose]: async () => { useUsageDatabase(undefined); await db.close(); } });
}
