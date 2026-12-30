import { mkdir } from "node:fs/promises";
import { dirname, join } from "node:path";
import { endUsage, evalUsage } from "model-usage";
import { openNorthdeskDatabase } from "../core/database.ts";
import { resolveModel } from "../llm.ts";
import { openScenarioStore } from "../scenarios/databaseStore.ts";
import { loadSeedScenarios } from "../scenarios/seed.ts";
import { agentCli } from "./agentBatch.ts";

const ROOT = join(import.meta.dir, "../../..");

evalUsage();
const database = openNorthdeskDatabase();
let code = 0;
try {
  code = await agentCli(process.argv.slice(2), {
    store: await openScenarioStore(database, loadSeedScenarios()),
    model: () => resolveModel(process.env.CHAT_MODEL, "CHAT_MODEL", process.env),
    write: async (path, text) => {
      const target = join(ROOT, path);
      await mkdir(dirname(target), { recursive: true });
      await Bun.write(target, text);
    },
    log: console.log,
  });
} finally {
  await endUsage();
  await database.close();
}
process.exit(code);
