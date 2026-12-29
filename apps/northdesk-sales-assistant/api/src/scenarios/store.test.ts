import { describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createSqliteScenarioStore } from "./sqliteStore.ts";
import { createMemoryScenarioStore, RUNS_KEPT_PER_MODE } from "./store.ts";
import type { NewRun } from "./run.ts";
import type { Scenario, ScenarioDraft } from "./types.ts";

const AT = "2026-12-17T00:00:00.000Z";

function seedScenario(id: string, title = `Seed ${id}`): Scenario {
  return {
    id,
    title,
    category: "availability",
    turns: [{ text: "10 ryz papieru A3" }],
    expectations: { tools: [{ id: "t1", kind: "availability", product: "papier A3", quantity: 10, status: "available" }], conversation: [] },
    status: "proposed",
    origin: "seed",
    note: "",
    today: "2026-12-17",
    createdAt: AT,
    updatedAt: AT,
  };
}

const draft: ScenarioDraft = {
  title: "Koszulki",
  category: "availability",
  turns: [{ text: "5 op. koszulek" }],
  expectations: {
    tools: [{ kind: "availability", product: "koszulki", quantity: 5, status: "available", suggested: true }],
    conversation: [{ kind: "language", language: "pl", suggested: true }],
  },
};

function run(scenarioId: string, mode: NewRun["mode"], ranAt: string): NewRun {
  return { scenarioId, mode, playedBy: "test", ranAt, status: "pass", transcript: [], results: [], notes: [] };
}

test("created scenarios get the next id, expectation ids and the 'added' origin", () => {
  const store = createMemoryScenarioStore([seedScenario("SCN-001"), seedScenario("SCN-007")], () => new Date(AT));
  const created = store.create(draft);
  expect(created).toMatchObject({ id: "SCN-008", origin: "added", status: "proposed", today: "2026-12-17", note: "" });
  expect(created.expectations.tools[0]?.id).toBe("t1");
  expect(created.expectations.conversation[0]?.id).toBe("c1");
});

test("marking reviewed confirms every suggested expectation; other edits keep the marks", () => {
  const store = createMemoryScenarioStore([]);
  const created = store.create(draft);
  expect(store.update(created.id, { note: "check A3 too" })?.expectations.tools[0]?.suggested).toBe(true);
  const reviewed = store.update(created.id, { status: "reviewed" });
  expect(reviewed?.expectations.tools[0]?.suggested).toBeUndefined();
  expect(reviewed?.expectations.conversation[0]?.suggested).toBeUndefined();
  expect(store.summaries()[0]?.suggested).toBe(0);
});

test("only added scenarios can be deleted, their runs go with them, and their id is never reused", () => {
  const store = createMemoryScenarioStore([seedScenario("SCN-001")]);
  const added = store.create(draft);
  store.addRun(run(added.id, "tools", AT));
  expect(store.remove("SCN-001")).toBe("seed");
  expect(store.remove("SCN-404")).toBe("not_found");
  expect(store.remove(added.id)).toBe("removed");
  expect(store.runs(added.id)).toEqual([]);
  expect(store.create(draft).id).toBe("SCN-003");
});

test("the latest run per mode is summarized and older runs beyond the limit are dropped", () => {
  const store = createMemoryScenarioStore([seedScenario("SCN-001")]);
  for (let index = 0; index < RUNS_KEPT_PER_MODE + 3; index += 1) {
    store.addRun(run("SCN-001", "tools", `2026-12-17T10:${String(index).padStart(2, "0")}:00.000Z`));
  }
  store.addRun({ ...run("SCN-001", "transcript", "2026-12-17T09:00:00.000Z"), status: "fail", results: [{ expectationId: "c1", level: "conversation", expected: "x", actual: "y", pass: false }] });
  const runs = store.runs("SCN-001");
  expect(runs.filter((item) => item.mode === "tools")).toHaveLength(RUNS_KEPT_PER_MODE);
  expect(runs[0]?.ranAt).toBe("2026-12-17T10:12:00.000Z");
  const latest = store.summaries()[0]?.latest;
  expect(latest?.tools).toMatchObject({ ranAt: "2026-12-17T10:12:00.000Z", status: "pass" });
  expect(latest?.transcript).toMatchObject({ status: "fail", passed: 0, failed: 1 });
  expect(latest?.model).toBeUndefined();
});

test("an added scenario that was exported and committed becomes a seed scenario", () => {
  const store = createMemoryScenarioStore([]);
  const added = store.create(draft);
  const exported = { ...seedScenario(added.id), title: added.title, turns: added.turns };
  const reopened = createMemoryScenarioStore([exported], undefined, store.snapshot());
  expect(reopened.list().map((scenario) => [scenario.id, scenario.origin])).toEqual([[added.id, "seed"]]);
});

test("a workspace keeps its edits to seed scenarios and gains the seed scenarios it lacks", () => {
  const first = createMemoryScenarioStore([seedScenario("SCN-001")]);
  first.update("SCN-001", { status: "disputed", note: "A3 is not the point" });
  const reopened = createMemoryScenarioStore([seedScenario("SCN-001", "Renamed in the repo"), seedScenario("SCN-002")], undefined, first.snapshot());
  expect(reopened.get("SCN-001")).toMatchObject({ title: "Seed SCN-001", status: "disputed", note: "A3 is not the point" });
  expect(reopened.get("SCN-002")?.origin).toBe("seed");
});

test("SQLite: added scenarios, reviews and runs survive a restart; a grown seed is merged in", () => {
  const folder = mkdtempSync(join(tmpdir(), "scenarios-test-"));
  const path = join(folder, "scenarios.sqlite");
  try {
    const first = createSqliteScenarioStore(path, [seedScenario("SCN-001")]);
    const added = first.create(draft);
    first.update("SCN-001", { status: "reviewed" });
    first.addRun(run(added.id, "tools", AT));
    first.close();

    const second = createSqliteScenarioStore(path, [seedScenario("SCN-001"), seedScenario("SCN-002")]);
    try {
      expect(second.list().map((scenario) => [scenario.id, scenario.origin, scenario.status])).toEqual([
        ["SCN-001", "seed", "reviewed"],
        ["SCN-002", "seed", "proposed"],
        ["SCN-003", "added", "proposed"],
      ]);
      expect(added.id).toBe("SCN-002");
      // The repo's new SCN-002 is someone else's scenario, so this workspace's own moved, runs included.
      expect(second.runs("SCN-003")).toHaveLength(1);
      expect(second.get("SCN-003")?.note).toBe("Renumbered from SCN-002: the repo's scenarios now use that id.");
      expect(second.create(draft).id).toBe("SCN-004");
    } finally {
      second.close();
    }
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});

describe("seed updates reach a workspace only where nobody edited the copy", () => {
  const SEED_AT = "2026-12-17T00:00:00.000Z";
  const toolRun = (scenarioId: string): NewRun => ({ ...run(scenarioId, "tools", "2026-12-17T10:00:00.000Z") });
  const modelRun = (scenarioId: string): NewRun => ({ ...run(scenarioId, "model", "2026-12-17T11:00:00.000Z") });
  const v1 = () => [seedScenario("SCN-001"), seedScenario("SCN-002")];
  const v2 = () => v1().map((item) => ({ ...item, title: `${item.title} (v2)`, note: "repo fix" }));

  test("an untouched copy is replaced; its tool runs are dropped, model runs kept with a note", () => {
    const first = createMemoryScenarioStore(v1());
    first.addRun(toolRun("SCN-001"));
    first.addRun(modelRun("SCN-001"));
    const next = createMemoryScenarioStore(v2(), () => new Date("2026-12-18T08:00:00Z"), first.snapshot());
    expect(next.get("SCN-001")).toMatchObject({ title: "Seed SCN-001 (v2)", note: "repo fix", origin: "seed" });
    expect(next.runs("SCN-001").map((item) => item.mode)).toEqual(["model"]);
    expect(next.runs("SCN-001")[0]?.notes).toEqual(["Checked against an earlier version of this scenario; the repo's version replaced it on 2026-12-18."]);
    expect(next.summaries().some((item) => item.seedChanged)).toBe(false);
  });

  test("an edited copy (status, note or content) is kept and flagged; a later unchanged seed clears nothing", () => {
    const first = createMemoryScenarioStore(v1());
    first.update("SCN-001", { status: "disputed" });
    first.update("SCN-002", { note: "mine" });
    const next = createMemoryScenarioStore(v2(), undefined, first.snapshot());
    expect(next.get("SCN-001")).toMatchObject({ title: "Seed SCN-001", status: "disputed" });
    expect(next.get("SCN-002")).toMatchObject({ title: "Seed SCN-002", note: "mine" });
    expect(next.summaries().filter((item) => item.seedChanged).map((item) => item.id)).toEqual(["SCN-001", "SCN-002"]);
    // The same seed again changes nothing and keeps the flag.
    const again = createMemoryScenarioStore(v2(), undefined, next.snapshot());
    expect(again.get("SCN-001")?.status).toBe("disputed");
    expect(again.summaries().filter((item) => item.seedChanged)).toHaveLength(2);
  });

  test("a copy whose content equals the new seed is left alone and recorded", () => {
    const first = createMemoryScenarioStore(v1());
    first.update("SCN-001", { title: "Seed SCN-001 (v2)", note: "repo fix" });
    const next = createMemoryScenarioStore(v2(), undefined, first.snapshot());
    expect(next.summaries().find((item) => item.id === "SCN-001")?.seedChanged).toBeUndefined();
    expect(next.snapshot().seedApplied?.["SCN-001"]).toBeDefined();
  });

  test("a workspace saved before the tracking: never updated means untouched, any update means edited", () => {
    const legacy = createMemoryScenarioStore(v1(), () => new Date("2026-12-17T08:00:00Z"));
    legacy.update("SCN-001", { status: "reviewed", note: "Wszystko jest dobrze" });
    legacy.addRun(modelRun("SCN-001"));
    legacy.addRun(toolRun("SCN-002"));
    const { seedApplied: _dropped, ...old } = legacy.snapshot();
    expect(old.scenarios.find((item) => item.id === "SCN-002")).toMatchObject({ createdAt: SEED_AT, updatedAt: SEED_AT });

    const next = createMemoryScenarioStore(v2(), undefined, old);
    expect(next.get("SCN-001")).toMatchObject({ title: "Seed SCN-001", status: "reviewed", note: "Wszystko jest dobrze" });
    expect(next.runs("SCN-001").map((item) => item.mode)).toEqual(["model"]);
    expect(next.get("SCN-002")).toMatchObject({ title: "Seed SCN-002 (v2)" });
    expect(next.runs("SCN-002")).toEqual([]);
    expect(next.summaries().find((item) => item.id === "SCN-001")?.seedChanged).toBe(true);
    // Reviewed against an unchanged seed: kept and not flagged.
    const same = createMemoryScenarioStore(v1(), undefined, old);
    expect(same.get("SCN-001")?.status).toBe("reviewed");
    expect(same.summaries().find((item) => item.id === "SCN-001")?.seedChanged).toBeUndefined();
  });

  test("SQLite: the replacement is written once and survives a reopen", () => {
    const folder = mkdtempSync(join(tmpdir(), "scenarios-seed-"));
    const path = join(folder, "scenarios.sqlite");
    try {
      createSqliteScenarioStore(path, v1()).close();
      const second = createSqliteScenarioStore(path, v2());
      second.update("SCN-002", { note: "mine" });
      second.close();
      const third = createSqliteScenarioStore(path, v2().map((item) => ({ ...item, title: `${item.title}+` })));
      try {
        expect(third.get("SCN-001")?.title).toBe("Seed SCN-001 (v2)+");
        expect(third.get("SCN-002")).toMatchObject({ title: "Seed SCN-002 (v2)", note: "mine" });
        expect(third.summaries().find((item) => item.id === "SCN-002")?.seedChanged).toBe(true);
      } finally {
        third.close();
      }
    } finally {
      rmSync(folder, { recursive: true, force: true });
    }
  });
});
