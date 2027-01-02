import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { toDxf } from "../export/dxf";
import { dist, type Point, rectangle } from "../geo/polygon";
import { frame, smooth } from "../rules/garden";
import type { Project, Variant } from "../project";
import { parseSkill } from "../skills";
import type { LayoutElement } from "../types";
import { brief, layoutOf, squareCard, zoning } from "@/testing/cards";
import { allSides, besideSide, dimensionText, extent, placeSides, sidesOf, unrealSize } from "./dimensions";

const el = (over: Partial<LayoutElement>): LayoutElement => ({ id: "e", kind: "bed", label: "Element", x: 10, y: 30, width: 4, depth: 2, rotation: 0, ...over });
const lengths = (e: LayoutElement) => sidesOf(e)?.map((s) => Number(dist(...s).toFixed(2)));
const corner: Point[] = [[0, 0], [6, 0], [6, 2], [2, 2], [2, 5], [0, 5]];

describe("dimensions", () => {
  test("every side of an irregular shape is given, also after a turn", () => {
    expect(lengths(el(frame(corner)))).toEqual([6, 2, 4, 3, 2, 5]);
    expect(lengths({ ...el(frame(corner)), rotation: 33 })).toEqual([6, 2, 4, 3, 2, 5]);
    expect(dimensionText(el(frame(corner)))).toBe("18,0 m², w obrysie 6,00 × 5,00 m, boki 6,00 / 2,00 / 4,00 / 3,00 / 2,00 / 5,00 m");
  });
  test("a point on a straight side does not split it", () => {
    expect(lengths(el(frame([[0, 0], [2, 0], [4, 0], [4, 3], [0, 3]])))).toEqual([4, 3, 4, 3]);
  });
  test("a rectangle gives width and depth, a circle and a soft line give no sides", () => {
    expect(lengths(el({ rotation: 20 }))).toEqual([4, 2]);
    expect(sidesOf(el({ round: true }))).toBeNull();
    const soft = el(frame(smooth(corner)));
    expect(sidesOf(soft)).toBeNull();
    expect(dimensionText(soft)).toContain("w obrysie");
  });
  test("an outline that is a rectangle is described as one", () => {
    expect(dimensionText(el(frame(rectangle(0, 0, 13.18, 1.2, 62))))).toBe("13,18 × 1,20 m, 15,8 m²");
  });
  test("a slanted shape is measured along itself, not along north", () => {
    const [length, width] = extent(rectangle(5, 5, 8, 1, 45));
    expect(length).toBeCloseTo(8);
    expect(width).toBeCloseTo(1);
  });
  test("the length stands inside the shape and is never upside down", () => {
    const ring = rectangle(0, 0, 4, 2, 0);
    for (const s of [[[2, 1], [-2, 1]], [[-2, 1], [2, 1]]] as [Point, Point][]) {
      const { at, angle } = besideSide(s, ring, 0.5);
      expect(at[1]).toBeCloseTo(0.5);
      expect(Math.abs(angle)).toBeCloseTo(0);
    }
  });
  test("a height says whether it is given, assumed or that of the plants", () => {
    expect(dimensionText(el({ kind: "gazebo", height: 3 }))).toEndWith("wys. 3,0 m");
    expect(dimensionText(el({ kind: "gazebo" }))).toEndWith("wys. 2,8 m (przyjęta)");
    expect(dimensionText(el({ plants: [{ name: "Tawuła", count: 2, spread: 1, height: 1.2 }, { name: "Funkia", count: 2, spread: 0.6, height: 0.5 }] }))).toEndWith("rośliny do 1,2 m");
    expect(dimensionText(el({ kind: "terrace" }))).toBe("4,00 × 2,00 m");
  });
  test("an outline without any size has no infinite sizes", () => {
    expect(dimensionText(el({ outline: [[0, 0], [0, 0], [0, 0]] }))).toBe("0,0 m², w obrysie 0,00 × 0,00 m");
  });
  const thing = (item: LayoutElement["item"], width: number, depth: number, more = {}) => unrealSize(el({ kind: "furniture", item, width, depth, ...more }));
  test("things as sold are accepted", () => {
    expect([thing("dining", 3, 2.6), thing("dining", 1.6, 0.7), thing("lounge", 2.1, 0.9), thing("lounge", 0.8, 0.8), thing("hammock", 1.1, 1.1)]).toEqual([null, null, null, null, null]);
    expect(unrealSize(el({ kind: "shed", width: 1.5, depth: 0.75 }))).toBeNull();
    expect(unrealSize(el({ kind: "parking", width: 5, depth: 2.5 }))).toBeNull();
    expect(unrealSize(el({ kind: "bed", width: 0.2, depth: 0.2 }))).toBeNull();
    expect(thing("dining", 0.5, 0.5, { existing: true })).toBeNull();
  });
  test("things too small, too large or of unreal height are named", () => {
    expect(thing("dining", 0.5, 0.5)).toBe("Element: 0,50 × 0,50 m, a najmniejszy prawdziwy rozmiar to 1,00 × 0,60 m");
    for (const text of [thing("dining", 12, 3), thing("firepit", 6, 6), thing("grill", 4, 4), thing("planter", 5, 5), thing("other", 20, 20)]) expect(text).toContain("największy");
    expect(unrealSize(el({ kind: "carport", width: 2, depth: 4 }))).toContain("najmniejszy");
    expect(unrealSize(el({ kind: "carport", width: 3, depth: 5.5, height: 0.2 }))).toContain("wysokość 0,20 m");
    expect(unrealSize(el({ kind: "gazebo", width: 3, depth: 3, height: 100 }))).toContain("wysokość");
  });
  test("lengths on the drawing do not cover each other, and larger letters leave some out", () => {
    const house = { id: "own", kind: "m", storeys: 1, polygon: [rectangle(20, 20, 10, 8, 0)], onParcel: true };
    const strip = el({ id: "strip", ...frame([[0, 0], [20, 0], [20, 0.8], [0, 0.8]]) });
    const sides = allSides({ buildings: [house] } as never, [strip]);
    expect(sides.filter((s) => s.id === "").map((s) => dist(...s.segment)).toSorted()).toEqual([10, 10, 8, 8]);
    const small = placeSides(sides, 0.2, []);
    expect(small).toHaveLength(8);
    const large = placeSides(sides, 1.5, []);
    expect(large.filter((l) => l.id === "").length).toBeGreaterThan(0);
    for (const [i, p] of large.entries()) for (const q of large.slice(i + 1)) expect(dist(p.at, q.at)).toBeGreaterThan(1.3);
    expect(placeSides([sides.find((s) => s.id === "strip")!], 0.2, [{ at: [10, 0.1], radius: 3 }])).toHaveLength(0);
  });
  test("a DXF carries the sides of irregular elements in metres", () => {
    const skill = parseSkill("garden", readFileSync("skills/garden/SKILL.md", "utf8"), readFileSync("skills/garden/rules.json", "utf8"));
    const variant = { layout: layoutOf([el(frame([[5, 5], [8.21, 5], [8.21, 7.34], [5, 9]]))]), corrections: 0 } as unknown as Variant;
    const project = { zoning: zoning(), assumptions: { access: null }, brief, tasks: [], decision: null, variants: [variant] } as unknown as Project;
    const lines = toDxf({ card: squareCard(), project, skill, variant }).split("\r\n");
    expect(lines).toContain("3.21");
    expect(lines).toContain("2.34");
  });
  test("a DXF takes no codes from a label, has no halves of emoji and warns about missing plots", () => {
    const skill = parseSkill("garden", readFileSync("skills/garden/SKILL.md", "utf8"), readFileSync("skills/garden/rules.json", "utf8"));
    const bed = { ...el(frame([[5, 5], [8, 5], [8, 8], [5, 8]])), label: "A%%u 50% \u{1F331} ż" };
    const variant = { layout: layoutOf([bed]), corrections: 0 } as unknown as Variant;
    const card = squareCard();
    const project = { parcelId: card.id, plots: [card.id, "326201_1.0001.2"], zoning: zoning(), assumptions: { access: null }, brief, tasks: [], decision: null, variants: [variant] } as unknown as Project;
    const text = toDxf({ card, project, skill, variant });
    expect(text).toContain("A% %u 50% ? \\U+017C");
    expect(text).not.toMatch(/%%|\\U\+D[89A-F]/);
    expect(text).toContain("UWAGA: terenu nie da si");
  });
});
