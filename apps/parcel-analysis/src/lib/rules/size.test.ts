import { afterAll, beforeAll, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { emptyStore } from "@/testing/store";
import { showSpecies } from "../garden/catalogue";
import { goodElements, layoutOf, zoning } from "@/testing/cards";
import { toGarden } from "../agent/garden";
import { buildCard } from "../card";
import { projectPatch } from "../project";
import { loadSkills } from "../skills";
import type { Layout, LayoutElement } from "../types";
import { checkLayout } from "./check";
import { showPieces } from "@/lib/garden/pieces/known";
import { STARTER_PIECES } from "@/lib/garden/pieces/sets/rows";

beforeAll(async () => { showSpecies(await (await emptyStore()).species.all()); showPieces(STARTER_PIECES); });
afterAll(() => { showSpecies(null); showPieces(null); });

const fixture = (path: string) => JSON.parse(readFileSync(join(process.cwd(), "fixtures", path), "utf8"));
const RECT = "326201_1.2010.9-36.json";
const card = buildCard(fixture(`parcels/${RECT}`), true);
const accepted = (layout: Layout, base?: LayoutElement[]) => projectPatch.safeParse({ variants: [{ layout, corrections: 0, edited: true, base }] }).success;
const beds = (n: number, over: (i: number) => Partial<LayoutElement>): Layout =>
  layoutOf(Array.from({ length: n }, (_, i) => ({ id: `e${i}`, kind: "bed", label: `E${i}`, x: 20, y: 20, width: 30, depth: 30, rotation: 0, ...over(i) })));
const star = (corners: number, lobes: number) => Array.from({ length: corners }, (_, i): [number, number] => {
  const t = (i / corners) * 2 * Math.PI;
  const r = 0.3 + 0.2 * Math.sin(lobes * t);
  return [r * Math.cos(t), r * Math.sin(t)];
});
const plants = (kinds: number, count: number, spread = 0.1) => Array.from({ length: kinds }, (_, i) => ({ name: `p${i}`, count, spread: spread + i / 100, height: 1 }));

test("what the agent makes can be saved", () => {
  for (const file of readdirSync(join(process.cwd(), "fixtures/layouts"))) for (const elements of fixture(`layouts/${file}`) as LayoutElement[][]) expect(accepted(layoutOf(elements), elements)).toBe(true);
  const { layout: garden } = toGarden(fixture(`gardens/${RECT}`), card, { name: "a", priority: "b" });
  expect(accepted(garden, garden.elements)).toBe(true);
  // A rich garden: 35 elements, 20 of them rounded beds with a hundred plants.
  expect(accepted(beds(35, (i) => ({ x: (i % 6) * 6, y: Math.floor(i / 6) * 6, width: 6, depth: 6, ...(i < 20 && { outline: star(80, 3), plants: plants(5, 20, 0.4) }) })))).toBe(true);
});

test("a layout that would take long to check is refused", () => {
  const far = goodElements().map((e, i) => (i ? e : { ...e, x: 1e9 }));
  const refused: Record<string, Layout> = {
    "as in the review": beds(80, (i) => ({ outline: star(400, 17), rotation: i * 7 })),
    elements: beds(71, () => ({})),
    corners: beds(11, () => ({ outline: star(400, 1) })),
    crossings: beds(60, (i) => ({ rotation: i * 1.4 })),
    plants: beds(5, () => ({ plants: plants(10, 300) })),
    place: layoutOf(far),
    outline: beds(1, () => ({ outline: [[0, 0], [50, 0], [0, 50]] })),
  };
  for (const [why, layout] of Object.entries(refused)) expect([why, accepted(layout)]).toEqual([why, false]);
  expect(accepted(layoutOf(goodElements()), beds(11, () => ({ outline: star(400, 1) })).elements)).toBe(false);
});

test("the largest accepted layouts are checked in about a second", async () => {
  const rules = (await loadSkills()).find((s) => s.id === "garden")!.rules;
  const layouts = [
    beds(4, (i) => ({ x: 20 + i * 12, width: 10, depth: 10, plants: plants(10, 300) })),
    beds(10, (i) => ({ x: (i % 4) * 9, y: Math.floor(i / 4) * 9, width: 9, depth: 9, outline: star(400, 5), plants: plants(10, 60) })),
    beds(33, (i) => ({ rotation: i * 2.7 })),
  ];
  for (const layout of layouts) {
    expect(accepted(layout)).toBe(true);
    const before = process.cpuUsage();
    checkLayout(card, zoning(), rules, { access: null }, layout, { buildingType: "", minArea: null, wishes: "" });
    const { user, system } = process.cpuUsage(before);
    // About a second on a laptop. The room is for a slow CI machine, which needs about three times as long. Time of the processor, because the tests of the other apps run at the same time and a clock counts the waiting too.
    expect((user + system) / 1000).toBeLessThan(6000);
  }
}, 30_000);
