import { expect, test } from "bun:test";
import { demoCard } from "@/testing/demo";
import { emptyGarden, between, cornerOf, copyTo, coveredBy, directionAt, drawSurface, hasCorners, restacked } from "./handmade";
import { editsSince, lostEdits, undoEdit } from "../edits";
import { dist, pointInPolygon, type Point, rectangle } from "../geo/polygon";
import { layoutSchema, projectPatch } from "../project";
import { LARGEST } from "../rules/size";
import type { LayoutElement } from "../types";
import { gardenZoning } from "../agent/zoning";
import { checkLayout, shapeOf } from "../rules/check";
import { loadSkills } from "../skills";

const plot = demoCard("326201_1.2010.9/36");
const b = plot.polygon[0]!;
const house = rectangle(b.reduce((s, p) => s + p[0], 0) / b.length, b.reduce((s, p) => s + p[1], 0) / b.length, 10, 8, 20);
const card = { ...plot, buildings: [...plot.buildings, { id: "made", kind: "m", storeys: 1, polygon: [house], onParcel: true }] };
/** A place on the lawn with room around it. */
const lawn = ((): Point => {
  const [xs, ys] = [b.map((p) => p[0]), b.map((p) => p[1])];
  let best: [Point, number] = [[0, 0], -1];
  for (let x = Math.min(...xs); x < Math.max(...xs); x += 0.5) for (let y = Math.min(...ys); y < Math.max(...ys); y += 0.5) {
    if (!pointInPolygon([x, y], card.polygon) || pointInPolygon([x, y], [house])) continue;
    const room = Math.min(...[...b, ...house].map((p) => dist(p, [x, y])));
    if (room > best[1]) best = [[x, y], room];
  }
  return best[0];
})();
const drawn = (elements: LayoutElement[], kind: "terrace" | "path" | "bed" = "terrace", at = lawn, size = 2) => {
  const next = drawSurface(card, elements, kind, at, [at[0] + size, at[1] + size]);
  if ("problem" in next) throw new Error(next.problem);
  return next;
};

test("a surface lies along the closest wall or boundary, from the first corner on, with sides of whole 10 cm", () => {
  const { elements: [e] } = drawn([]);
  expect(Math.abs(e!.rotation)).toBeLessThanOrEqual(45);
  expect(e!.rotation).toBe(directionAt(card, lawn));
  expect(Math.min(...shapeOf(e!).map((p) => dist(p, lawn)))).toBeLessThan(0.02);
  for (const side of [e!.width, e!.depth]) expect(side * 10).toBeCloseTo(Math.round(side * 10), 6);
  expect(e).toMatchObject({ id: "terrace-1", kind: "terrace", label: "Taras" });
});

test("a corner that is dragged leaves the opposite one in its place, at any turn", () => {
  const e = { x: 3, y: 4, width: 4, depth: 2, rotation: 30 };
  const still = cornerOf(e, [-1, -1]);
  const [x, y] = cornerOf(e, [1, 1]);
  const larger = between(still, [x + 1, y + 1], 30);
  expect(dist(cornerOf(larger, [-1, -1]), still)).toBeLessThan(0.02);
  expect(between(still, [x, y], 30)).toMatchObject({ width: 4, depth: 2 });
  const turned = between([0, 0], [-3, -1], 0);
  expect(turned).toEqual({ x: -1.5, y: -0.5, width: 3, depth: 1, rotation: 0 });
});

test("a slip of the hand, the house, the neighbour's plot and a full garden are refused", () => {
  expect(drawSurface(card, [], "bed", lawn, [lawn[0] + 0.1, lawn[1] + 0.1])).toMatchObject({ problem: expect.stringContaining("Za mały") });
  const middle: Point = [house.reduce((s, p) => s + p[0], 0) / house.length, house.reduce((s, p) => s + p[1], 0) / house.length];
  expect(drawSurface(card, [], "bed", [middle[0] - 0.5, middle[1] - 0.5], [middle[0] + 0.5, middle[1] + 0.5])).toEqual({ problem: "Tu stoi dom." });
  expect(drawSurface(card, [], "bed", [900, 900], [903, 903])).toMatchObject({ problem: expect.stringContaining("poza działką") });
  const full = Array.from({ length: LARGEST.elements }, (_, i): LayoutElement => ({ id: `p-${i}`, kind: "path", label: "x", x: 0, y: 0, width: 1, depth: 1, rotation: 0 }));
  expect(drawSurface(card, full, "bed", lawn, [lawn[0] + 2, lawn[1] + 2])).toMatchObject({ problem: expect.stringContaining(`${LARGEST.elements}`) });
});

test("a copy has its own id, stands beside the first one, and is not a thing that was already there", () => {
  const first = drawn([], "path", lawn, 1);
  const source = { ...first.elements[0]!, existing: true };
  const next = copyTo(card, [source], source);
  if ("problem" in next) throw new Error(next.problem);
  const copy = next.elements[1]!;
  expect(copy).toMatchObject({ id: "path-2", label: "Ścieżka", width: source.width });
  expect(copy.existing).toBeUndefined();
  expect(coveredBy(next.elements, copy.id)).toEqual({ above: false, below: false });
  expect(copyTo(card, [source], source, lawn)).toMatchObject({ elements: [source, { x: Math.round(lawn[0] * 100) / 100 }] });
  expect(copyTo(card, [source], source, [900, 900])).toHaveProperty("problem");
});

test("the order counts only between things of one layer that cover each other", () => {
  const one = drawn([]);
  const two = drawn(one.elements);
  const three = drawn(two.elements, "bed");
  const [a, c, bed] = three.elements.map((e) => e.id);
  expect(coveredBy(three.elements, a!)).toEqual({ above: true, below: false });
  expect(coveredBy(three.elements, c!)).toEqual({ above: false, below: true });
  expect(coveredBy(three.elements, bed!)).toEqual({ above: false, below: false });
  expect(restacked(three.elements, a!, "front").map((e) => e.id)).toEqual([c!, bed!, a!]);
  expect(restacked(three.elements, c!, "back").map((e) => e.id)).toEqual([c!, a!, bed!]);
});

test("things with a size of their own have no corners to pull", () => {
  const { elements: [e] } = drawn([]);
  expect(hasCorners(e!)).toBe(true);
  for (const kind of ["tree", "furniture", "shed"] as const) expect(hasCorners({ ...e!, kind })).toBe(false);
});

test("an empty garden can be saved and checked, and everything put into it is a change that the agent keeps", async () => {
  const garden = emptyGarden();
  expect(projectPatch.safeParse({ variants: [garden] }).success).toBe(true);
  const skill = (await loadSkills()).find((s) => s.rules.use === "garden")!;
  const check = checkLayout(card, gardenZoning(null, card), skill.rules, { access: null }, garden.layout, { buildingType: "", minArea: null, wishes: "" });
  expect(check.metrics.garden!.lawn).toBeGreaterThan(10);
  const { elements } = drawn(garden.layout.elements);
  expect(layoutSchema.safeParse({ ...garden.layout, elements }).success).toBe(true);
  expect(editsSince(garden.base, elements)).toMatchObject([{ id: "terrace-1", before: null }]);
});

test("a thing drawn in the place of a removed one of the same name is a new thing, which the agent may not remove", () => {
  const { elements: base } = drawn([]);
  const next = drawSurface(card, [], "terrace", lawn, [lawn[0] + 3, lawn[1] + 3], base);
  if ("problem" in next) throw new Error(next.problem);
  expect(next.id).toBe("terrace-2");
  const edits = editsSince(base, next.elements);
  expect(edits.map((e) => [e.id, e.before === null, e.after === null])).toEqual([["terrace-1", false, true], ["terrace-2", true, false]]);
  expect(lostEdits(edits, next.elements, next.elements)).toEqual([]);
  expect(lostEdits(edits, [...next.elements, { ...base[0]!, id: "terrace-9" }], next.elements)).toHaveLength(1);
  expect(undoEdit(base, next.elements, "terrace-1").map((e) => e.id).toSorted()).toEqual(["terrace-1", "terrace-2"]);
});

test("copies made one after another never stand on the same point", () => {
  let { elements } = drawn([], "path", lawn, 1);
  const first = elements[0]!;
  for (let i = 0; i < 9; i++) {
    const next = copyTo(card, elements, first);
    if ("problem" in next) throw new Error(next.problem);
    elements = next.elements;
  }
  expect(new Set(elements.map((e) => `${e.x},${e.y}`)).size).toBe(10);
});

test("a copy of a tree that grows there without a known species stays one that grows there", () => {
  const tree: LayoutElement = { id: "tree-1", kind: "tree", label: "Drzewo", x: lawn[0], y: lawn[1], width: 3, depth: 3, rotation: 0, round: true, existing: true };
  expect(copyTo(card, [tree], tree)).toMatchObject({ elements: [tree, { id: "tree-2", existing: true }] });
});
