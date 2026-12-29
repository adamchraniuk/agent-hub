import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { cheapestBuild } from "./cheapest";
import { loadSkills } from "./skills";
import type { Fixed, Needs, Part } from "./types";

const catalog = JSON.parse(readFileSync("catalog/parts.json", "utf8")) as Part[];
const skills = await loadSkills();

test("a search in the whole catalogue does not hold the server, also when a needed part was given up", () => {
  const started = performance.now();
  for (const { id, minimums } of skills) for (const fixed of [{}, { cooler: null }, { gpu: null }, { cooler: null, gpu: null }] as Fixed[]) for (const quiet of [false, true]) {
    const needs = { use: id, resolution: null, budget: null, quiet, small: false, wifi: false, ramGb: 32, storageGb: null, wishes: "" } as Needs;
    cheapestBuild(catalog, fixed, needs, minimums);
  }
  expect(performance.now() - started).toBeLessThan(4000);
});
