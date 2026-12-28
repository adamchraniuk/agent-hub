import { mkdir } from "node:fs/promises";
import { dirname, join } from "node:path";
import { resolveModel } from "../llm.ts";
import { loadSeedScenarios } from "../scenarios/seed.ts";
import { createSqliteScenarioStore, scenariosDbPath } from "../scenarios/sqliteStore.ts";
import { agentCli } from "./agentBatch.ts";

const ROOT = join(import.meta.dir, "../../..");

const store = createSqliteScenarioStore(scenariosDbPath(), loadSeedScenarios());
let code = 0;
try {
  code = await agentCli(process.argv.slice(2), {
    store,
    model: () => resolveModel(process.env.CHAT_MODEL, "CHAT_MODEL", process.env),
    write: async (path, text) => {
      const target = join(ROOT, path);
      await mkdir(dirname(target), { recursive: true });
      await Bun.write(target, text);
    },
    log: console.log,
  });
} finally {
  store.close();
}
process.exit(code);
