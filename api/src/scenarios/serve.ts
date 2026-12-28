import { resolveModel } from "../llm.ts";
import { handleScenarios, type ScenarioDeps } from "./routes.ts";
import { loadSeedScenarios } from "./seed.ts";
import { createSqliteScenarioStore, scenariosDbPath } from "./sqliteStore.ts";

let deps: ScenarioDeps | undefined;

function open(): ScenarioDeps {
  const chat = resolveModel(process.env.CHAT_MODEL, "CHAT_MODEL", process.env);
  return {
    store: createSqliteScenarioStore(scenariosDbPath(), loadSeedScenarios()),
    ...(chat.ok && { model: { model: chat.model, spec: chat.spec } }),
  };
}

/** The server's entry point for `/api/scenarios/*`; opens the workspace on first use. */
export function serveScenarios(request: Request, path: string[]): Promise<Response | undefined> {
  deps ??= open();
  return handleScenarios(request, path, deps);
}
