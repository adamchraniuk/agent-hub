import type { Database } from "database";
import { createWorkspace } from "../core/workspace.ts";
import { createMemoryScenarioStore, type ScenarioSnapshot, type ScenarioStore } from "./store.ts";
import type { Scenario } from "./types.ts";

export async function openScenarioStore(db: Database, seed: Scenario[]): Promise<ScenarioStore> {
  const { read, change } = createWorkspace(db, "scenarios", (saved?: ScenarioSnapshot) => createMemoryScenarioStore(seed, undefined, saved));

  // Writes back the seed scenarios a database saved before the seed grew.
  await change(() => undefined);

  return {
    list: () => read((store) => store.list()),
    get: (id) => read((store) => store.get(id)),
    create: (draft) => change((store) => store.create(draft)),
    update: (id, patch) => change((store) => store.update(id, patch)),
    remove: (id) => change((store) => store.remove(id)),
    addRun: (run) => change((store) => store.addRun(run)),
    runs: (id) => read((store) => store.runs(id)),
    summaries: () => read((store) => store.summaries()),
    createBatch: (meta, scenarios) => change((store) => store.createBatch(meta, scenarios)),
    finishBatch: (id, at) => change((store) => store.finishBatch(id, at)),
    listBatches: () => read((store) => store.listBatches()),
    getBatch: (id) => read((store) => store.getBatch(id)),
    setBaseline: (id, at) => change((store) => store.setBaseline(id, at)),
    baselines: () => read((store) => store.baselines()),
  };
}
