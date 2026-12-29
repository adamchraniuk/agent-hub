import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { cheapestBuild } from "./cheapest";
import { minimums, needs, PARTS } from "@/testing/parts";
import { loadSkills } from "./skills";
import type { Fixed, Needs, Part } from "./types";

const catalog = JSON.parse(readFileSync("catalog/parts.json", "utf8")) as Part[];
const skills = await loadSkills();

test("a search in the whole catalogue does not hold the server, also when a needed part was given up", () => {
  const started = performance.now();
  for (const { id, minimums } of skills) for (const fixed of [{}, { cooler: null }, { gpu: null }, { cooler: null, gpu: null }, { ram: null }, { cpu: null }] as Fixed[]) for (const quiet of [false, true]) {
    const needs = { use: id, resolution: null, budget: null, quiet, small: false, wifi: false, ramGb: 32, storageGb: null, wishes: "" } as Needs;
    cheapestBuild(catalog, fixed, needs, minimums);
  }
  expect(performance.now() - started).toBeLessThan(8000);
}, 20_000);

const changed = (id: string, change: Partial<Part>) => (p: Part): Part => (p.id === id ? ({ ...p, ...change } as Part) : p);

test("a weak power supply stays possible while a card of unknown power may still come", () => {
  const parts = PARTS.map(changed("gpu", { power: null })).filter((p) => p.kind !== "gpu" || p.id === "gpu").filter((p) => p.kind !== "psu" || p.id === "psu").map(changed("psu", { power: 100 }));
  expect(cheapestBuild(parts, {}, needs(), minimums)!.build).toMatchObject({ gpu: { id: "gpu" }, psu: { id: "psu" } });
});

test("of two parts with one id the first counts, as everywhere else", () => {
  const later = [changed("case", { id: "cpu", price: 9000 })(PARTS.find((p) => p.id === "case")!), changed("cpu-blind", { id: "cpu-cheap", socket: "none", price: 9000 })(PARTS.find((p) => p.id === "cpu-blind")!)];
  const expected = cheapestBuild(PARTS, {}, needs(), minimums);
  expect(cheapestBuild([...PARTS, ...later], {}, needs(), minimums)).toEqual(expected);
});
