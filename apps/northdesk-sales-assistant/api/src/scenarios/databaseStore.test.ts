import { expect, test } from "bun:test";
import { sharedDatabase } from "../testing/programs.ts";
import { openScenarioStore } from "./databaseStore.ts";
import { AT, draft, run, seedScenario } from "./fixtures.ts";

test("added scenarios, reviews and runs survive a restart; a grown seed is merged in", async () => {
  const database = await sharedDatabase();
  const first = await openScenarioStore(database(), [seedScenario("SCN-001")]);
  const added = await first.create(draft);
  await first.update("SCN-001", { status: "reviewed" });
  await first.addRun(run(added.id, "tools", AT));

  const second = await openScenarioStore(database(), [seedScenario("SCN-001"), seedScenario("SCN-002")]);
  expect((await second.list()).map((scenario) => [scenario.id, scenario.origin, scenario.status])).toEqual([
    ["SCN-001", "seed", "reviewed"],
    ["SCN-002", "seed", "proposed"],
    ["SCN-003", "added", "proposed"],
  ]);
  expect(added.id).toBe("SCN-002");
  // The repo's new SCN-002 is someone else's scenario, so this workspace's own moved, runs included.
  expect(await second.runs("SCN-003")).toHaveLength(1);
  expect((await second.get("SCN-003"))?.note).toBe("Renumbered from SCN-002: the repo's scenarios now use that id.");
  expect((await second.create(draft)).id).toBe("SCN-004");
});

test("the replacement of an untouched seed copy is written once and survives a reopen", async () => {
  const database = await sharedDatabase();
  const v1 = [seedScenario("SCN-001"), seedScenario("SCN-002")];
  const v2 = v1.map((item) => ({ ...item, title: `${item.title} (v2)`, note: "repo fix" }));
  await openScenarioStore(database(), v1);
  const second = await openScenarioStore(database(), v2);
  await second.update("SCN-002", { note: "mine" });
  const third = await openScenarioStore(database(), v2.map((item) => ({ ...item, title: `${item.title}+` })));
  expect((await third.get("SCN-001"))?.title).toBe("Seed SCN-001 (v2)+");
  expect(await third.get("SCN-002")).toMatchObject({ title: "Seed SCN-002 (v2)", note: "mine" });
  expect((await third.summaries()).find((item) => item.id === "SCN-002")?.seedChanged).toBe(true);
});

test("runs and scenarios that two programs add at once are all kept, under ids of their own", async () => {
  const database = await sharedDatabase();
  const seed = [seedScenario("SCN-001")];
  const stores = [await openScenarioStore(database(), seed), await openScenarioStore(database(), seed)];
  const runs = await Promise.all(Array.from({ length: 10 }, (_, index) => stores[index % 2]!.addRun(run("SCN-001", "model", AT))));
  const created = await Promise.all(Array.from({ length: 6 }, (_, index) => stores[index % 2]!.create(draft)));
  expect(new Set(runs.map((item) => item.id)).size).toBe(10);
  expect(await stores[0]!.runs("SCN-001")).toHaveLength(10);
  expect(new Set(created.map((item) => item.id)).size).toBe(6);
  expect(await stores[1]!.list()).toHaveLength(7);
});
