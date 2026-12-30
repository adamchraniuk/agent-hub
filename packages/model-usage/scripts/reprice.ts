import { openUsageDatabase, reprice } from "../src";

const db = openUsageDatabase();
console.log(`Costs filled in: ${await reprice(db)}`);
await db.close();
