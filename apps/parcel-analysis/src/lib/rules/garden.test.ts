import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { describeGarden, gardenAnswer, gardenText, toGarden } from "../agent/garden";
import { area, areaOf, bounds, dist, type Point, rectangle, subtract } from "../geo/polygon";
import { placePlants, plantList } from "../garden/plants";
import { sizeText } from "../garden/labels";
import { parseSkill } from "../skills";
import type { LayoutElement } from "../types";
import { emptyStore } from "@/testing/store";
import { PlantBook } from "../agent/plants";
import { showSpecies } from "../garden/catalogue";
import { brief, layoutOf, squareCard, zoning } from "@/testing/cards";
import { checkLayout, shapeOf } from "./check";
import { frame, smooth, trimBeds } from "./garden";
import { showPieces } from "@/lib/garden/pieces/known";
import { STARTER_PIECES } from "@/lib/garden/pieces/sets/rows";

beforeAll(async () => { showSpecies(await (await emptyStore()).species.all()); showPieces(STARTER_PIECES); });
afterAll(() => { showSpecies(null); showPieces(null); });

const skill = parseSkill("garden", readFileSync("skills/garden/SKILL.md", "utf8"), readFileSync("skills/garden/rules.json", "utf8"));
const house = rectangle(20, 20, 10, 8, 0);
const card = (over = {}) => {
  const c = squareCard();
  return { ...c, buildings: [{ id: "own", kind: "m", storeys: 1, polygon: [house], onParcel: true }], ...over };
};
const el = (over: Partial<LayoutElement>): LayoutElement => ({ id: "e", kind: "bed", label: "Element", x: 10, y: 30, width: 4, depth: 2, rotation: 0, ...over });
const status = (elements: LayoutElement[], id: string, access: Point | null = null, c = card()) =>
  checkLayout(c, zoning(), skill.rules, { access }, layoutOf(elements), brief).results.find((r) => r.id === id)?.status;
const shrubs = (count: number, spread = 1) => [{ name: "Tawuła", count, spread, height: 1 }];

describe("garden rules", () => {
  test("nothing stands on the house, and a crown may reach only slightly over it", () => {
    expect(status([el({ x: 20, y: 20 })], "existing")).toBe("fail");
    const tree = (x: number) => el({ kind: "tree", round: true, x, y: 20, width: 3, depth: 3, plants: shrubs(1, 3) });
    expect(status([tree(13)], "existing")).toBe("pass");
    expect(status([tree(15)], "existing")).toBe("fail");
  });
  test("furniture may stand on a terrace, not on a bed or on other furniture", () => {
    const table = el({ id: "t", kind: "furniture", item: "dining", width: 2, depth: 1.5 });
    expect(status([table, el({ kind: "terrace" })], "overlap")).toBe("pass");
    expect(status([table, el({ kind: "bed" })], "overlap")).toBe("fail");
    expect(status([table, el({ kind: "furniture", item: "grill", width: 1, depth: 1 })], "overlap")).toBe("fail");
    expect(status([el({ id: "c", kind: "carport" }), el({ kind: "drive", width: 6, depth: 4 })], "overlap")).toBe("pass");
    expect(status([el({ id: "c", kind: "carport" }), el({ kind: "terrace" })], "overlap")).toBe("fail");
  });
  test("nothing stands under a gazebo with furniture of its own", () => {
    const table = el({ id: "t", kind: "furniture", item: "dining", width: 2, depth: 1.5 });
    const gazebo = (piece?: string) => el({ id: "g", kind: "gazebo", width: 4, depth: 4, piece });
    expect(status([table, gazebo("gazebo-timber-frame-gable")], "gazebo-full")).toBe("fail");
    expect(status([{ ...table, x: 20, y: 5 }, gazebo("gazebo-timber-frame-gable")], "gazebo-full")).toBe("pass");
    expect(status([table, gazebo("gazebo-octagon-white-lantern")], "gazebo-full")).toBeUndefined();
    expect(status([table, gazebo()], "gazebo-full")).toBeUndefined();
  });
  test("an open fire keeps its distance from the house, whatever it is built into, and a heater may stand beside it", () => {
    const beside = (over: Partial<LayoutElement>) => status([el({ kind: "furniture", x: 28, y: 20, width: 2, depth: 2, ...over })], "fire");
    expect(beside({ item: "firepit" })).toBe("fail");
    expect(beside({ item: "firepit", piece: "firepit-steel-collar" })).toBe("fail");
    expect(beside({ item: "lounge", piece: "lounge-concrete-fire-pit" })).toBe("fail");
    expect(beside({ item: "lounge", piece: "lounge-wood-corner" })).toBeUndefined();
    expect(beside({ item: "firepit", piece: "firepit-heater-mushroom" })).toBeUndefined();
  });
  test("too many grown plants fail, too few leave a bare bed", () => {
    expect(status([el({ plants: shrubs(6) })], "plants-fit")).toBe("pass");
    expect(status([el({ plants: shrubs(6) })], "beds-full")).toBe("pass");
    expect(status([el({ plants: shrubs(40) })], "plants-fit")).toBe("fail");
    expect(status([el({ plants: shrubs(2) })], "beds-full")).toBe("fail");
    expect(status([el({})], "plants-named")).toBe("fail");
  });
  test("plants with opposite needs in one bed are a question, and unknown or existing ones are not", () => {
    const bed = (names: string[], over: Partial<LayoutElement> = {}) => status([el({ plants: names.map((name) => ({ name, count: 1, spread: 0.5, height: 0.5 })), ...over })], "plants-together");
    expect(bed(["Różanecznik", "Lawenda wąskolistna"])).toBe("verify");
    expect(bed(["Różanecznik", "Lawenda wąskolistna"], { existing: true })).toBe("pass");
    expect(bed(["Róża okrywowa", "Lawenda wąskolistna"])).toBe("pass");
    expect(bed(["Różanecznik", "Magnolia"])).toBe("pass");
    expect(bed(["Paproć", "Rozchodnik okazały"])).toBe("verify");
  });
  test("a carport needs a way in for the car", () => {
    const carport = el({ id: "c", kind: "carport", x: 20, y: 10, width: 3, depth: 5 });
    const drive = el({ id: "d", kind: "drive", x: 20, y: 3.75, width: 3, depth: 7.5 });
    expect(status([carport], "access", [20, 0])).toBe("fail");
    expect(status([carport, drive], "access", [20, 0])).toBe("pass");
    const unknown = card({ edges: card().edges.map((e) => ({ ...e, road: false })) });
    expect(status([carport, drive], "access", null, unknown)).toBe("verify");
  });
  test("a roof over the coverage limit is a question for the office, not a pass", () => {
    const huge = el({ kind: "carport", x: 10, y: 32, width: 12, depth: 12 });
    const tight = { ...zoning(), values: { ...zoning().values, maxCoverage: 6 } };
    const run = (e: LayoutElement) => checkLayout(card(), tight, skill.rules, { access: null }, layoutOf([e]), brief).results.find((r) => r.id === "plan-coverage")!.status;
    expect(run(huge)).toBe("verify");
    expect(run({ ...huge, width: 3, depth: 3 })).toBe("pass");
  });
});

describe("shapes", () => {
  test("an outline moves, turns and scales with its element", () => {
    const triangle: Point[] = [[0, 0], [4, 0], [0, 3]];
    const e = el(frame(triangle));
    expect(area([shapeOf(e)])).toBeCloseTo(6);
    expect(area([shapeOf({ ...e, rotation: 40, x: 9, width: e.width * 2 })])).toBeCloseTo(12);
    expect(sizeText(e)).toBe("6,0 m²");
    expect(sizeText(el({ width: 3, depth: 5.5 }))).toBe("3,00 × 5,50 m");
  });
  test("rounded corners stay inside the points", () => {
    const square: Point[] = [[0, 0], [10, 0], [10, 10], [0, 10]];
    expect(areaOf(subtract([[smooth(square)]], [[square]]))).toBeLessThan(0.001);
  });
  test("a bed drawn over the house and paving is cut to fit", () => {
    const bed = el({ x: 14, y: 20, width: 6, depth: 4 });
    const path = el({ id: "p", kind: "path", x: 11.25, y: 20, width: 0.5, depth: 4 });
    const [cut] = trimBeds(card(), [bed, path]);
    expect(area([shapeOf(cut!)])).toBeCloseTo(14, 1);
    expect(status([{ ...cut!, plants: shrubs(5) }, path], "overlap")).toBe("pass");
  });
});

describe("plants", () => {
  test("stand apart at their grown width and spread over the whole bed", () => {
    const placed = placePlants(rectangle(0, 0, 12, 1.5, 20), shrubs(12, 0.8));
    expect(placed).toHaveLength(12);
    placed.forEach((p, i) => placed.slice(i + 1).forEach((q) => expect(dist(p.at, q.at)).toBeGreaterThanOrEqual(0.8 * 0.85 - 1e-9)));
    const b = bounds(placed.map((p) => p.at));
    expect(b.maxX - b.minX).toBeGreaterThan(8);
  });
  test("the list adds up the same plant and leaves out what is already there", () => {
    const list = plantList([el({ plants: shrubs(3) }), el({ id: "b", label: "Druga", plants: shrubs(4) }), el({ id: "c", existing: true, plants: shrubs(9) })]);
    expect(list).toMatchObject([{ name: "Tawuła", count: 7, places: ["Element", "Druga"] }]);
  });
});

test("the task says how much sun there is beside each wall of the house", () => {
  const text = describeGarden(card({ origin: [8445081, 5891422] }), zoning(), skill, brief, { access: null }, skill.variants[0]!, false);
  const hours = (at: string) => Number(new RegExp(`\\(${at}\\) (\\d+) h`).exec(text)?.[1]);
  expect(hours("20, 15")).toBeGreaterThan(hours("20, 25"));
  expect(hours("20, 25")).toBeLessThan(9);
});

test("a design survives the way to the model and back", () => {
  const variant = { name: "A", priority: "B" };
  const elements = [el({ ...frame([[5, 28], [12, 28], [8, 33]]), plants: shrubs(4) }), el({ id: "t", kind: "tree", round: true, x: 30, y: 33, width: 3, depth: 3, height: 5, plants: shrubs(1, 3) })];
  const book = new PlantBook(elements);
  const { layout: back } = toGarden(gardenAnswer.parse({ rationale: "", language: "pl", ground: null, safeFor: [], wanted: [], takenOut: null, missing: [], elements: JSON.parse(gardenText(elements, book)) }), card(), variant, book);
  expect(back.elements).toHaveLength(2);
  expect(back.elements.map((e) => e.plants)).toEqual(elements.map((e) => e.plants));
  back.elements.forEach((e, i) => expect(area([shapeOf(e)])).toBeCloseTo(area([shapeOf(elements[i]!)]), 1));
});
