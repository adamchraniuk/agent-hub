import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { inLanguage } from "language/server";
import { showSpecies } from "@/lib/garden/catalogue";
import { brief, layoutOf, squareCard, zoning } from "@/testing/cards";
import { emptyStore } from "@/testing/store";
import { dist, type Point, rectangle } from "../geo/polygon";
import { parseSkill } from "../skills";
import type { LayoutElement, ParcelCard } from "../types";
import { checkLayout } from "./check";
import { toBoundary, toRoofs } from "./garden";
import { headline } from "./headline";
import { atDistance, brokenIn, distanceFrom, farthestFrom, movedTo, nearestPlace, stoppedBy, wayToBoundary } from "./place";

beforeAll(async () => showSpecies(await (await emptyStore()).species.all()));
afterAll(() => showSpecies(null));

const skill = parseSkill("garden", readFileSync("skills/garden/SKILL.md", "utf8"), readFileSync("skills/garden/rules.json", "utf8")).rules;
const el = (over: Partial<LayoutElement>): LayoutElement => ({ id: "e", kind: "furniture", item: "bench", label: "Ławka", x: 10, y: 30, width: 2, depth: 2, rotation: 0, ...over });
const fire = (over: Partial<LayoutElement> = {}) => el({ id: "fire", item: "firepit", label: "Palenisko", width: 1, depth: 1, x: 1.3, y: 30, ...over });
const bed = (over: Partial<LayoutElement>) => el({ id: "bed", kind: "bed", item: undefined, label: "Warzywnik", plants: [{ name: "Tawuła", count: 4, spread: 1, height: 1 }], ...over });
/** 40 x 40 m, a road along the south side, a house of 10 x 8 m in the middle. */
const plot = (): ParcelCard => ({ ...squareCard(), buildings: [{ id: "own", kind: "m", storeys: 1, polygon: [rectangle(20, 20, 10, 8, 0)], onParcel: true }] });

function trial(elements: LayoutElement[], id: string, card = plot()) {
  const checkOf = (list: LayoutElement[]) => checkLayout(card, zoning(), skill, { access: null }, layoutOf(list), brief);
  const before = checkOf(elements);
  return {
    before,
    stopped: (p: Point) => stoppedBy(before, checkOf(movedTo(elements, id, p)), movedTo(elements, id, p), id, skill).map((b) => b.key),
    nearest: (from: Point) => {
      const search = nearestPlace({ card, skill, elements, id, from, checkOf });
      for (;;) { const next = search.next(); if (next.done) return next.value; }
    },
  };
}

describe("trying another place", () => {
  test("a fire pit too close to the boundary goes the shortest way, to the whole limit", () => {
    const { nearest, stopped, before } = trial([fire()], "fire");
    expect(brokenIn(before).map((b) => b.key)).toContain("fire:fire");
    expect(stopped([1.3, 30])).toEqual(["fire:fire"]);
    const place = nearest([1.3, 30])!;
    expect(stopped(place)).toEqual([]);
    expect(place[1]).toBeCloseTo(30, 1);
    expect(toBoundary(plot(), fire({ x: place[0], y: place[1] }))).toBeCloseTo(3, 2);
    expect(toBoundary(plot(), fire({ x: place[0], y: place[1] }))).toBeGreaterThanOrEqual(3 - 1e-9);
  });
  test("a move that mends the distance and lands on a bed does not fit, and the nearest place is beside the bed", () => {
    const elements = [fire(), bed({ x: 5, y: 30, width: 3, depth: 4 })];
    const { nearest, stopped } = trial(elements, "fire");
    expect(stopped([3.6, 30])).toEqual(["overlap:fire:bed"]);
    const place = nearest([3.6, 30])!;
    expect(stopped(place)).toEqual([]);
    expect(dist(place, [3.6, 30])).toBeLessThan(2.7);
  });
  test("a rule of another element counts too: a gazebo may not come close to a fire", () => {
    const elements = [fire({ x: 10 }), el({ id: "g", kind: "gazebo", item: undefined, label: "Altana", x: 30, y: 30, width: 3, depth: 3, height: 2.5 })];
    expect(trial(elements, "g").stopped([14, 30])).toEqual(["fire:fire"]);
    expect(trial(elements, "g").stopped([15.6, 30])).toEqual([]);
  });
  test("a gazebo may not stand by a fire that already broke its rule, and the nearest place keeps the whole distance", () => {
    const gazebo = el({ id: "g", kind: "gazebo", item: undefined, label: "Altana", x: 30, y: 30, width: 3, depth: 3, height: 2.5 });
    const elements = [fire(), gazebo];
    const { before, nearest, stopped } = trial(elements, "g");
    expect(brokenIn(before).map((b) => b.key)).toContain("fire:fire");
    expect(stopped([5, 30])).toEqual(["fire:fire"]);
    expect(stopped([30, 10])).toEqual([]);
    const place = nearest([5, 30])!;
    expect(stopped(place)).toEqual([]);
    expect(toRoofs({ ...plot(), buildings: [] }, movedTo(elements, "g", place), fire())).toBeGreaterThanOrEqual(2.99);
    expect(dist(place, [5, 30])).toBeLessThan(2);
    const beside = trial([fire(), { ...gazebo, x: 5 }], "g");
    expect(beside.stopped([5, 30])).toEqual(["fire:fire"]);
    expect(beside.stopped([5, 31])).toEqual(["fire:fire"]);
  });
  test("what is broken elsewhere, or cannot be mended by moving, does not stop a move", () => {
    const elements = [el({ width: 0.1, depth: 0.1 }), el({ id: "a", x: 30, y: 5 }), el({ id: "b", x: 30.5, y: 5 })];
    const { before, stopped } = trial(elements, "e");
    expect(brokenIn(before).map((b) => b.key)).toEqual(expect.arrayContaining(["real-sizes:e", "overlap:a:b"]));
    expect(stopped([12, 30])).toEqual([]);
  });
  test("there is no place when the rest of the plot is taken", () => {
    const elements = [el({ x: 20, y: 20 }), bed({ id: "north", x: 20, y: 32, width: 40, depth: 16 }), bed({ id: "south", x: 20, y: 8, width: 40, depth: 16 }), bed({ id: "west", x: 7.5, y: 20, width: 15, depth: 8 }), bed({ id: "east", x: 32.5, y: 20, width: 15, depth: 8 })];
    expect(trial(elements, "e").nearest([20, 20])).toBeNull();
  });
  test("the slider sets the distance to one boundary, also of a turned element, and ends at the other side of the plot", () => {
    const bench = el({ x: 5, y: 30, rotation: 45 });
    const { edge, distance, from, to } = wayToBoundary(plot(), bench)!;
    expect(distance).toBeCloseTo(toBoundary(plot(), bench), 6);
    expect(dist(from, to)).toBeCloseTo(distance, 6);
    expect(distanceFrom(edge, bench)).toBeCloseTo(distance, 6);
    const [x, y] = atDistance(edge, bench, 3);
    expect(toBoundary(plot(), { ...bench, x, y })).toBeCloseTo(3, 1);
    expect(y).toBe(30);
    expect(farthestFrom(edge, plot(), bench)).toBeCloseTo(40 - 2 * Math.SQRT2, 6);
  });
  test("the boundary with the road does not count", () => {
    expect(wayToBoundary(plot(), fire({ x: 20, y: 1 }))!.edge.road).toBe(false);
  });
});

describe("the heading", () => {
  const says = (elements: LayoutElement[]) => headline(plot(), trial(elements, "").before, elements);
  test("names the thing and what is wrong with its place, and proposes the smaller one to move", () => {
    expect(says([fire()])).toMatchObject({ text: "Palenisko stoi za blisko granicy", move: "fire" });
    expect(says([fire({ x: 27, y: 20 })])).toMatchObject({ text: "Palenisko stoi za blisko budynku" });
    expect(says([el({ x: 40 })])).toMatchObject({ text: "Ławka wychodzi poza działkę", move: "e" });
    expect(says([bed({ width: 4, depth: 4 }), el({})])).toMatchObject({ text: "Warzywnik i Ławka nachodzą na siebie", move: "e" });
    inLanguage("en", () => expect(says([fire()])!.text).toBe("Palenisko stands too close to the boundary"));
  });
  test("a rule that no move can mend gives nothing to move, and an existing element stays", () => {
    expect(says([el({ width: 0.1, depth: 0.1, label: "Kamień" })])).toMatchObject({ move: null });
    expect(says([el({ x: 20, y: 20, existing: true })])).toMatchObject({ text: "Ławka wchodzi na budynek", move: null });
  });
});
