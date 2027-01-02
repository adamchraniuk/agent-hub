import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { emptyStore } from "@/testing/store";
import { brief, layoutOf, squareCard, zoning } from "@/testing/cards";
import { gardenAnswer, gardenText, keepPaving } from "../agent/garden";
import { runLayout } from "../agent/layout";
import type { ModelCall } from "../agent/model";
import { describeEdits, editsSince, editText, lostEdits } from "../edits";
import { area, areaOf, overlapArea, type Point, rectangle } from "../geo/polygon";
import { lengthOf, ribbon, walked } from "../geo/ribbon";
import { layoutSchema } from "../project";
import { checkLayout, lineOf, shapeOf } from "../rules/check";
import { enoughGreen, frame, greenLimit, groundOf } from "../rules/garden";
import { LARGEST, MOST_CORNERS, MOST_LINE_POINTS } from "../rules/size";
import { parseSkill } from "../skills";
import type { LayoutElement } from "../types";
import { showSpecies } from "./catalogue";
import { dimensionText, sidesOf } from "./dimensions";
import { copyTo, hasCorners } from "./handmade";
import { canReshape, type Drawn, drawnOf, pave, type PavingKind, reshaped, tangled } from "./paving";
import { showPieces } from "./pieces/known";
import { STARTER_PIECES } from "./pieces/sets/rows";
import { allOnPlot, keptOnPlot, snapTo } from "./snapping";

beforeAll(async () => { showSpecies(await (await emptyStore()).species.all()); showPieces(STARTER_PIECES); });
afterAll(() => { showSpecies(null); showPieces(null); });

const skill = parseSkill("garden", readFileSync("skills/garden/SKILL.md", "utf8"), readFileSync("skills/garden/rules.json", "utf8"));
const house = rectangle(20, 20, 10, 8, 0);
const card = { ...squareCard(), buildings: [{ id: "own", kind: "m", storeys: 1, polygon: [house], onParcel: true }] };
const square = (x: number, y: number, side: number): Point[] => [[x, y], [x + side, y], [x + side, y + side], [x, y + side]];
const surface = (points: Point[]): Drawn => ({ points, line: null });
const path = (points: Point[], width = 1.2, round = false): Drawn => ({ points, line: { width, round } });
const laid = (drawn: Drawn, kind: PavingKind = "path", on: LayoutElement[] = []) => {
  const next = pave(on, kind, drawn);
  if ("problem" in next) throw new Error(next.problem);
  return next.elements;
};
const changed = (e: LayoutElement, drawn: Drawn) => {
  const next = reshaped(e, drawn);
  if ("problem" in next) throw new Error(next.problem);
  return next.element;
};
/** What a project looks like after it was saved and read again. */
const reopened = (elements: LayoutElement[]) => layoutSchema.parse(JSON.parse(JSON.stringify(layoutOf(elements)))).elements;
const sizeOf = (e: LayoutElement) => area([shapeOf(e)]);

describe("a path drawn as a line", () => {
  test("covers its length times its width, with filled corners that count once", () => {
    expect(area([ribbon({ points: [[0, 0], [10, 0]], width: 1.2 })!])).toBeCloseTo(12, 6);
    expect(area([ribbon({ points: [[0, 0], [10, 0], [10, 5]], width: 1 })!])).toBeCloseTo(15, 6);
  });
  test("with round bends is shorter, starts and ends in the same places and stays narrow", () => {
    const points: Point[] = [[0, 0], [10, 0], [10, 10]];
    const soft = walked({ points, round: true });
    expect([soft[0], soft.at(-1)]).toEqual([[0, 0], [10, 10]]);
    expect(lengthOf({ points, round: true })).toBeLessThan(lengthOf({ points }));
    expect(area([ribbon({ points, width: 1, round: true })!])).toBeCloseTo(lengthOf({ points, round: true }), 1);
  });
  test("with as many bends as it may have still fits in one outline", () => {
    const points = Array.from({ length: MOST_LINE_POINTS }, (_, i): Point => [i * 2, i % 2 ? 6 : 0]);
    const [e] = laid(path(points, 0.6, true));
    expect(e!.outline!.length).toBeLessThanOrEqual(MOST_CORNERS);
    expect(reopened([e!])).toHaveLength(1);
  });
  test("that closes a loop is refused, because one shape has no hole", () => {
    const loop: Point[] = [[5, 5], [15, 5], [15, 12], [8, 12], [8, 2]];
    expect(ribbon({ points: loop, width: 1 })).toBeNull();
    expect(pave([], "path", path(loop, 1))).toMatchObject({ problem: expect.stringContaining("dwie ścieżki") });
  });
  test("can be made wider after it was saved and opened again, also after it was moved and turned", () => {
    const points: Point[] = [[4, 4], [12, 4], [12, 9]];
    const [saved] = reopened(laid(path(points, 1)));
    expect(lineOf(saved!)!.points.flat()).toEqual(points.flat().map((v) => expect.closeTo(v, 6)));
    const wide = changed(saved!, { ...drawnOf(saved!), line: { width: 2, round: false } });
    expect(sizeOf(wide)).toBeCloseTo(26, 5);
    expect(lineOf(wide)).toMatchObject({ width: 2 });
    const turned = { ...saved!, x: saved!.x + 3, rotation: 90 };
    const wideTurned = changed(turned, { ...drawnOf(turned), line: { width: 2, round: false } });
    expect(sizeOf(wideTurned)).toBeCloseTo(26, 5);
    expect(overlapArea([[shapeOf(wideTurned)]], [[shapeOf(turned)]])).toBeCloseTo(sizeOf(turned), 4);
  });
  test("says its width and length, and the rule for the width does not read the box around it", () => {
    const [slanted] = laid(path([[3, 3], [13, 13]], 0.6));
    expect(dimensionText(slanted!)).toBe("8,5 m², szerokość 0,60 m, długość 14,14 m");
    expect(sidesOf(slanted!)).toHaveLength(1);
    expect(hasCorners(slanted!)).toBe(false);
    const rules = { ...skill.rules, rules: [{ type: "size" as const, kind: "path" as const, minWidth: 0.8 }] };
    const company = (e: LayoutElement) => checkLayout(card, zoning(), rules, { access: null }, layoutOf([e]), brief).results.find((r) => r.id === "company-0");
    expect(company(slanted!)).toMatchObject({ status: "fail", detail: expect.stringContaining("0,60 m × 14,14 m") });
    expect(company(changed(slanted!, path([[3, 3], [13, 13]], 0.9)))?.status).toBe("pass");
  });
  test("a copy keeps the line", () => {
    const all = laid(path([[3, 3], [9, 3]]));
    const next = copyTo(card, all, all[0]!);
    expect("elements" in next && lineOf(next.elements[1]!)?.width).toBe(1.2);
  });
});

describe("a surface drawn by its corners", () => {
  test("is refused when its sides cross, touch or turn back, or when it is too small", () => {
    expect(pave([], "terrace", surface([[2, 2], [8, 8], [8, 2], [2, 8]]))).toMatchObject({ problem: "Boki nie mogą się przecinać." });
    expect(tangled([[0, 0], [6, 0], [6, 6], [3, 0], [0, 6]])).toBe(true);
    expect(tangled([[0, 0], [6, 0], [2, 0]], true)).toBe(true);
    expect(tangled(square(0, 0, 4))).toBe(false);
    expect(pave([], "terrace", surface(square(2, 2, 0.5)))).toHaveProperty("problem");
    expect(pave([], "terrace", surface([[2, 2], [8, 8]]))).toHaveProperty("problem");
  });
  test("that leaves the plot is saved and marked, and its corners stop at the boundary", () => {
    const edge = card.polygon[0]!;
    const beyond: Point = [Math.max(...edge.map((p) => p[0])) + 5, 10];
    expect(allOnPlot(card, [beyond])).toBe(false);
    expect(allOnPlot(card, [keptOnPlot(card, beyond)])).toBe(true);
    const all = laid(surface([[beyond[0] - 8, 5], [beyond[0], 5], [beyond[0], 9], [beyond[0] - 8, 9]]), "drive");
    expect(reopened(all)).toHaveLength(1);
    expect(checkLayout(card, zoning(), skill.rules, { access: null }, layoutOf(all), brief).results.find((r) => r.id === "inside")).toMatchObject({ status: "fail", elements: [all[0]!.id] });
  });
  test("gets its own name and id, and the limit of elements stays", () => {
    const two = laid(surface(square(8, 2, 3)), "terrace", laid(surface(square(2, 2, 3)), "terrace"));
    expect(two.map((e) => [e.id, e.label])).toEqual([["terrace-1", "Taras"], ["terrace-2", "Taras 2"]]);
    expect(pave(Array.from({ length: LARGEST.elements }, () => two[0]!), "path", surface(square(2, 2, 3)))).toMatchObject({ problem: expect.stringContaining("70") });
  });
  test("made from a turned rectangle keeps its place, and a round terrace has no corners", () => {
    const terrace: LayoutElement = { id: "t", kind: "terrace", label: "Taras", x: 10, y: 8, width: 5, depth: 3, rotation: 20 };
    const drawn = drawnOf(terrace);
    expect(overlapArea([[shapeOf(changed(terrace, drawn))]], [[shapeOf(terrace)]])).toBeCloseTo(15, 5);
    expect(canReshape(terrace)).toBe(true);
    expect(canReshape({ ...terrace, round: true })).toBe(false);
    expect(canReshape({ ...terrace, kind: "bed" })).toBe(false);
  });
});

describe("the live numbers", () => {
  const two = laid(surface(square(4, 4, 4)), "terrace", laid(surface(square(2, 2, 4)), "drive"));
  const limited = { ...zoning(), values: { ...zoning().values, minGreen: 60 } };
  test("count a shared part once, and are the ones that the rules use", () => {
    const ground = groundOf(card, two);
    expect(ground.paved).toBeCloseTo(28, 5);
    const { metrics } = checkLayout(card, limited, skill.rules, { access: null }, layoutOf(two), brief);
    expect(metrics.garden!.paved).toBeCloseTo(ground.paved, 6);
    expect((metrics.green * metrics.plotArea) / 100).toBeCloseTo(ground.green, 6);
    expect(ground.green).toBeCloseTo(metrics.plotArea - areaOf([[house]]) - 28, 4);
  });
  test("do not take from the green what a house or the land behind the boundary takes already", () => {
    const green = (elements: LayoutElement[]) => groundOf(card, elements).green;
    expect(green(laid(surface(square(17, 18, 3)), "terrace"))).toBeCloseTo(green([]), 5);
  });
  test("take the limit of this plot with its source, and know when there is none", () => {
    const limit = greenLimit(card, limited)!;
    expect(limit).toMatchObject({ percent: 60, area: expect.closeTo((checkLayout(card, limited, skill.rules, { access: null }, layoutOf([]), brief).metrics.plotArea * 60) / 100, 6) });
    expect(checkLayout(card, limited, skill.rules, { access: null }, layoutOf([]), brief).results.find((r) => r.id === "plan-green")).toMatchObject({ source: limit.source, status: "pass" });
    expect(enoughGreen(card, limit.area - 20, limit)).toBe(false);
    expect(greenLimit(card, { ...limited, values: { ...limited.values, minGreen: null } })).toBeNull();
  });
});

describe("pulling to walls and angles", () => {
  const near = (p: Point, options = {}) => snapTo(card, [], p, { within: 0.4, ...options });
  test("a corner goes first, then a wall, and nothing when it is turned off", () => {
    expect(near([15.1, 16.2])).toMatchObject({ at: [15, 16], why: "narożnik domu" });
    expect(near([18, 15.8])).toMatchObject({ at: [18, 16], why: "ściana domu" });
    expect(snapTo(card, [], [18, 15.8], { within: null })).toMatchObject({ at: [18, 15.8], why: "" });
  });
  test("a path lies along the wall with its edge", () => {
    expect(near([18, 15.3], { width: 1.2 }).at[1]).toBeCloseTo(15.4, 6);
  });
  test("a right angle to the last side, also when that side is slanted", () => {
    const { at, why } = near([5.1, 7.05], { near: [{ at: [6, 6], from: [3, 3] }] });
    expect(why).toContain("kąt prosty");
    expect((at[0] - 6) * 3 + (at[1] - 6) * 3).toBeCloseTo(0, 6);
  });
  test("the edge of other paving pulls, the corrected shape itself does not", () => {
    const all = laid(surface(square(4, 4, 4)), "terrace");
    expect(snapTo(card, all, [6, 8.2], { within: 0.4 })).toMatchObject({ at: [6, 8], why: "krawędź: Taras" });
    expect(snapTo(card, all, [6, 8.2], { within: 0.4, id: all[0]!.id }).why).toBe("");
  });
});

test("a project saved before opens as it was", () => {
  const old: LayoutElement[] = [
    { id: "p", kind: "path", label: "Ścieżka", x: 10, y: 8, width: 6, depth: 1.2, rotation: 15 },
    { id: "d", kind: "drive", label: "Podjazd", ...frame([[2, 2], [8, 2], [8, 6]]) },
  ];
  expect(reopened(old)).toEqual(old);
});

describe("the agent's correction", () => {
  const soft = laid(path([[4, 4], [14, 4], [14, 12]], 1.2, true), "path", laid(surface([[2, 20], [9, 20], [9, 26], [5, 24]]), "terrace"));
  /** What a model returns when it copies the corners it was given. */
  const echoed = (all: LayoutElement[], by: Point = [0, 0]) => (JSON.parse(gardenText(all)) as { id: string; kind: LayoutElement["kind"]; label: string; points: { x: number; y: number }[] }[])
    .map(({ id, kind, label, points }): LayoutElement => ({ id, kind, label, ...frame(points.map((p): Point => [p.x + by[0], p.y + by[1]])) }));
  const none = new Set<string>();

  test("gives a kept shape back with its line, also when it was moved", () => {
    expect(keepPaving(soft, echoed(soft), none)).toEqual(soft);
    const [, moved] = keepPaving(soft, echoed(soft, [1, 0]), none);
    expect(lineOf(moved!)!.width).toBe(1.2);
    expect(moved!.x).toBeCloseTo(soft[1]!.x + 1, 1);
  });
  test("takes a shape that was asked for in words, and holds one drawn by hand when nothing was asked", () => {
    const other = echoed(soft).map((e): LayoutElement => (e.id === "path-1" ? { ...e, ...frame([[4, 3], [14, 3], [14, 5], [4, 5]]) } : e));
    expect(keepPaving(soft, other, none)[1]).toEqual(other[1]!);
    expect(keepPaving(soft, other, new Set(["path-1"]))).toEqual(soft);
    expect(lostEdits(editsSince([], soft), other)).toHaveLength(1);
    expect(lostEdits(editsSince([], soft), keepPaving(soft, other, new Set(["path-1"])))).toEqual([]);
  });
});

describe("a correction by the agent, from the question to the layout", () => {
  const before = [...laid(path([[4, 5], [14, 5], [14, 12]], 1.2, true)), ...laid(surface([[28, 6], [36, 6], [36, 12], [31, 10]]), "terrace")];
  const element = (id: string, kind: string, points: Point[]) => ({ id, kind, label: id, shape: "polygon", x: null, y: null, width: null, depth: null, rotation: null, points: points.map(([x, y]) => ({ x, y })), curved: null, height: null, spaces: null, item: null, piece: null, existing: null, plants: null });
  const answer = gardenAnswer.parse({ rationale: "", language: "pl", ground: null, safeFor: [], wanted: [], takenOut: null, missing: [], elements: [element("path-1", "path", [[4, 3], [14, 3], [14, 6], [4, 6]]), element("terrace-1", "terrace", [[28, 6], [36, 6], [36, 12], [31, 10]])] });
  const revised = async (request: string) => {
    const call = (async () => ({ value: answer, usage: { input: 0, output: 0 } })) as unknown as ModelCall;
    const { layout } = await runLayout(call, { card, zoning: zoning(), skill: { ...skill, rules: { ...skill.rules, rules: [] } }, brief, assumptions: { access: null }, variant: { name: "A", priority: "B" }, change: { layout: layoutOf(before), request, edits: editsSince([], before) } });
    return layout.elements;
  };
  test("without words keeps both drawn shapes exactly, and the path its line", async () => {
    expect((await revised("")).map(({ label: _, ...e }) => e)).toEqual(before.map(({ label: _, ...e }) => e));
  });
  test("with words takes the new path, and still gives back the terrace that was not changed", async () => {
    const [road, terrace] = await revised("szersza ścieżka");
    expect(road!.line).toBeUndefined();
    expect(sizeOf(road!)).toBeCloseTo(30, 5);
    expect(terrace!.outline).toEqual(before[1]!.outline!);
  });
});

test("a corner pulled inside the box, another width and another kind are changes by hand", () => {
  const [e] = laid(surface([[2, 2], [10, 2], [10, 8], [6, 7], [2, 8]]), "terrace");
  const pulled = changed(e!, surface([[2, 2], [10, 2], [10, 8], [6, 4], [2, 8]]));
  expect([pulled.width, pulled.depth]).toEqual([e!.width, e!.depth]);
  const edits = editsSince([e!], [pulled]);
  expect(edits.map(editText)).toEqual(["nowy kształt"]);
  expect(describeEdits(edits)).toContain("a shape with corners");
  expect(editsSince([e!], [{ ...e!, kind: "drive" }]).map(editText)).toEqual(["teraz: Podjazd"]);
  expect(editsSince([e!], [{ ...e!, x: e!.x + 2 }]).map(editText)).toEqual(["przesunięcie o 2,00 m"]);
});
