import { expect, test } from "bun:test";
import { compareBatches, renderComparison } from "./index";
import { tally } from "./tally";
import type { Batch, BatchScenario } from "./types";

type Runs = (string | null)[];
/** Each run of a scenario by its mark; only "right" is good, and null did not reach the model. */
function batch(id: string, scenarios: Record<string, Runs>, meta: Partial<Batch["meta"]> = {}): Batch {
  const all = Object.entries(scenarios).map(([name, runs]): [string, BatchScenario] => {
    const scenario: BatchScenario = { title: name, category: "all", contentHash: "same", runs: 0, passed: 0, notRun: 0, expectations: {} };
    for (const mark of runs) tally(scenario, mark === null ? null : { passed: mark !== "silent", checks: [{ id: "net", expected: "net", pass: mark === "right", mark }] });
    return [name, scenario];
  });
  return {
    id, createdAt: "2026-11-20T10:00:00.000Z", status: "finished", scenarios: Object.fromEntries(all),
    meta: { git: { commit: "abc", dirty: false }, model: "scripted:test", startedAt: "", repeat: 1, today: ["2026-11-20"], scenarioSetHash: "set", scenarioIds: Object.keys(scenarios), ...meta },
  };
}
const classes = (before: Runs, now: Runs, meta?: Partial<Batch["meta"]>) => compareBatches(batch("a", { one: before }), batch("b", { one: now }, meta)).scenarios[0]!.class;

test("one bad run is a regression only where nothing is random", () => {
  expect(classes(["right"], ["silent"])).toBe("flaky");
  expect(classes(["right"], ["silent"], { deterministic: true })).toBe("regression");
  expect(classes(["silent"], ["right"], { deterministic: true })).toBe("fixed");
  expect(classes(["right", "right"], ["silent", "silent"])).toBe("regression");
});

test("a run that the provider stopped is neither good nor bad", () => {
  expect(classes(["right"], [null])).toBe("not_run");
  expect(classes([null], ["silent", "silent"])).toBe("not_run");
  expect(classes(["right", "right"], [null, "right", "right"])).toBe("unchanged");
});

test("the report shows how a value changed, also when it was wrong before and when the scenario still passes", () => {
  const [before, now] = [batch("a", { x: ["empty"], y: ["right"], z: ["right"] }), batch("b", { x: ["silent"], y: ["empty"], z: ["right"] })];
  const report = renderComparison(compareBatches(before, now), before, now, "Reading");
  expect(report).toContain("# Reading: b against baseline a");
  expect(report).toContain("| x x | flaky | 1/1 | 0/1 | net: empty → silent |");
  expect(report).toContain("| y y | unchanged | 1/1 | 1/1 | net: right → empty |");
  expect(report).not.toContain("| z z |");
});

test("the same marks in more runs are not a change", () => {
  const [before, now] = [batch("a", { x: ["empty"] }), batch("b", { x: ["empty", "empty", "empty"] })];
  expect(compareBatches(before, now).scenarios[0]!.expectations).toEqual([]);
  const later = batch("c", { x: ["empty", "empty", "silent"] });
  expect(renderComparison(compareBatches(before, later), before, later, "Reading")).toContain("net: empty → 2 empty, 1 silent");
});
