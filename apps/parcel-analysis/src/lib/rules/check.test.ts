import { beforeAll, describe, expect, test } from "bun:test";
import { brief, goodElements, layoutOf, squareCard, zoning } from "@/testing/cards";
import { areaOf, type Point, rectangle } from "../geo/polygon";
import { loadSkills, type Skill } from "../skills";
import type { Brief, LayoutElement, ParcelCard, ParcelSources, SourceName, Zoning } from "../types";
import { buildableArea, checkLayout, planArea, type RuleResult, wallsOf, zoneAllows } from "./check";
import type { CompanyRule } from "./skillRules";

let skill: Skill;
let service: Skill;
beforeAll(async () => {
  const skills = await loadSkills();
  skill = skills.find((s) => s.id === "detached-house")!;
  service = skills.find((s) => s.id === "small-service")!;
});

interface Options { card?: ParcelCard; zoning?: Zoning; use?: Skill; access?: Point | null; brief?: Partial<Brief> }
const run = (elements: LayoutElement[], o: Options = {}) => checkLayout(o.card ?? squareCard(), o.zoning ?? zoning(), (o.use ?? skill).rules, { access: o.access ?? null }, layoutOf(elements), { ...brief, ...o.brief });
const change = (id: string, over: Partial<LayoutElement>) => goodElements().map((e) => (e.id === id ? { ...e, ...over } : e));
const without = (id: string) => goodElements().filter((e) => e.id !== id);
const get = (results: RuleResult[], id: string) => results.find((r) => r.id === id);
const status = (elements: LayoutElement[], id: string, o?: Options) => get(run(elements, o).results, id)?.status;

test("the reference layout breaks nothing", () => {
  const check = run(goodElements());
  expect(check.results.filter((r) => r.status === "fail")).toEqual([]);
  expect(check.ok).toBe(true);
});

test("metrics are computed from the drawing", () => {
  const { metrics } = run(goodElements());
  expect(metrics.plotArea).toBeCloseTo(1600, 6);
  expect(metrics.coverage).toBeCloseTo(7.5, 6);
  expect(metrics.floorAreaRatio).toBeCloseTo(0.15, 6);
  expect(metrics.green).toBeCloseTo((1 - (120 + 25 + 44 + 22.5 + 24) / 1600) * 100, 6);
  expect(metrics).toMatchObject({ spaces: 2, requiredSpaces: 1 });
});

describe("geometry", () => {
  test("an element outside the parcel", () => expect(status(change("terrace", { x: 39 }), "inside")).toBe("fail"));
  test("a building over parking", () => expect(status(change("parking", { x: 19 }), "overlap")).toBe("fail"));
  test("a path may cross a drive", () => expect(status(change("path", { x: 10, y: 5, depth: 8 }), "overlap")).toBe("pass"));
  test("a drive that stops before the road", () => expect(status(change("drive", { y: 6.5, depth: 9 }), "access")).toBe("fail"));
  test("a drive that does not reach the parking", () => expect(status(change("drive", { y: 4, depth: 8 }), "access")).toBe("fail"));
  test("a drive made of two joined parts", () => {
    const parts = [...change("drive", { y: 3, depth: 6 }), { id: "d2", kind: "drive", label: "Podjazd 2", x: 10, y: 8.5, width: 4, depth: 5, rotation: 0 } as LayoutElement];
    expect(status(parts, "access")).toBe("pass");
  });
  test("a drive that meets the parking only at a corner", () => {
    expect(status(change("parking", { x: 14.5, y: 13.5 }), "access")).toBe("fail");
    expect(status(change("parking", { x: 12, y: 13.5 }), "access")).toBe("pass");
  });
  test("drive parts that meet only at a corner are not one drive", () => {
    const second = (x: number) => ({ id: "d2", kind: "drive", label: "Podjazd 2", x, y: 8.5, width: 4, depth: 5, rotation: 0 }) as LayoutElement;
    expect(status([...change("drive", { x: 6, y: 3, depth: 6 }), second(10)], "access")).toBe("fail");
    expect(status([...change("drive", { x: 9, y: 3, depth: 6 }), second(10)], "access")).toBe("pass");
  });
  test("a drive at an angle to the road is connected, one at the very end of the road is not", () => {
    const turned = (rotation: number) => {
      const reach = (4 * Math.sin((rotation * Math.PI) / 180) + 12 * Math.cos((rotation * Math.PI) / 180)) / 2;
      const [x, y] = [20, reach];
      const end: Point = [x - 6 * Math.sin((rotation * Math.PI) / 180), y + 6 * Math.cos((rotation * Math.PI) / 180)];
      return [...without("parking").filter((e) => e.kind !== "drive"), { ...goodElements()[2]!, x, y, width: 4, depth: 12, rotation },
        { ...goodElements()[1]!, x: end[0] - 2.5 * Math.sin((rotation * Math.PI) / 180), y: end[1] + 2.5 * Math.cos((rotation * Math.PI) / 180), rotation }];
    };
    for (const rotation of [15, 30, 45]) expect(status(turned(rotation), "access")).toBe("pass");
    const card = squareCard({ landUse: [{ code: "dr", polygon: [rectangle(4, -5, 8, 10, 0)] }, { code: "R", polygon: [rectangle(20, 20, 40, 40, 0)] }] });
    expect(card.edges.some((e) => e.road)).toBe(true);
    expect(status(goodElements(), "access", { card })).toBe("fail");
  });
  test("the drive has to start at the chosen access point", () => {
    expect(status(goodElements(), "access", { access: [10, 0] })).toBe("pass");
    expect(status(goodElements(), "access", { access: [30, 0] })).toBe("fail");
  });
  test("an existing building blocks new elements and counts towards coverage", () => {
    const card = squareCard({ buildings: [{ id: "b", kind: "m", storeys: 1, polygon: [rectangle(24, 20, 10, 10, 0)] }] });
    expect(status(goodElements(), "existing", { card })).toBe("fail");
    expect(run(without("house"), { card }).metrics.coverage).toBeCloseTo(6.25, 6);
  });
});

describe("§ 11: building and boundary", () => {
  const blank: LayoutElement["openings"] = ["front", "back", "left"];
  test("a blank wall at 3 m passes, at 2.9 m fails", () => {
    expect(status(change("house", { x: 31, openings: blank }), "boundary-wall")).toBe("pass");
    expect(status(change("house", { x: 31.1, openings: blank }), "boundary-wall")).toBe("fail");
  });
  test("a wall with a window needs 4 m", () => {
    expect(status(change("house", { x: 30 }), "boundary-opening")).toBe("pass");
    expect(status(change("house", { x: 31 }), "boundary-opening")).toBe("fail");
    expect(status(change("house", { x: 31, openings: blank }), "boundary-opening")).toBe("pass");
  });
  test("no distance is required towards a road", () => {
    const house = change("house", { y: 5.2 });
    expect(status(house, "boundary-wall")).toBe("pass");
    expect(status(house, "boundary-opening")).toBe("pass");
  });
  test("walls turn with the building", () => {
    const [front] = wallsOf({ id: "a", kind: "building", label: "", x: 0, y: 0, width: 10, depth: 6, rotation: 90 });
    expect(front!.normal[0]).toBeCloseTo(1, 9);
    expect(front!.normal[1]).toBeCloseTo(0, 9);
  });
  test("a terrace needs 1.5 m", () => {
    expect(status(change("terrace", { x: 35.4 }), "boundary-terrace")).toBe("pass");
    expect(status(change("terrace", { x: 35.6 }), "boundary-terrace")).toBe("fail");
  });
});

describe("§ 16: parking", () => {
  const row = (id: string, x: number, y: number, spaces: number): LayoutElement => ({ id, kind: "parking", label: id, x, y, width: spaces * 2.5, depth: 5, rotation: 0, spaces });
  const plain = squareCard();
  test("3 m from the boundary, and up to 4 spaces of a house may be closer with screening", () => {
    expect(status([row("p", 20, 30, 8)], "parking-boundary", { use: service })).toBe("pass");
    expect(status([row("p", 20, 36, 8)], "parking-boundary", { use: service })).toBe("fail");
    expect(status(change("parking", { x: 4 }), "parking-boundary")).toBe("verify");
  });
  test("areas closer than 5 m form one group, which then needs 6 m", () => {
    const wide = squareCard({ polygon: [rectangle(50, 20, 100, 40, 0)], landUse: [], buildingLines: [] });
    expect(status([row("a", 20, 33, 6), row("b", 40.1, 33, 6)], "parking-boundary", { card: wide, use: service })).toBe("pass");
    expect(status([row("a", 20, 33, 6), row("b", 39.9, 33, 6)], "parking-boundary", { card: wide, use: service })).toBe("fail");
  });
  test("towards a road no distance is required", () => expect(status([row("p", 20, 2.5, 8)], "parking-boundary", { card: plain, use: service })).toBe("pass"));
  test("a house next door within 7 m has to be verified", () => {
    const card = squareCard({ buildings: [{ id: "n", kind: "m", storeys: 1, polygon: [rectangle(-5, 13, 8, 8, 0)] }] });
    expect(status(change("parking", { x: 7 }), "parking-neighbours", { card })).toBe("verify");
    expect(status(change("parking", { x: 10 }), "parking-neighbours", { card })).toBe("pass");
  });
  test("own windows matter only above two spaces per dwelling", () => {
    expect(status(goodElements(), "parking-own")).toBeUndefined();
    expect(status(change("parking", { x: 12, width: 7.5, spaces: 3 }), "parking-own")).toBe("fail");
  });
});

describe("§ 19 and § 20: waste", () => {
  const waste = (x: number, y: number): LayoutElement => ({ id: "w", kind: "waste", label: "Odpady", x, y, width: 2, depth: 2, rotation: 0 });
  test("a missing place is reported, not failed", () => expect(status(goodElements(), "waste-missing")).toBe("verify"));
  test("3 m from the boundary", () => {
    expect(status([...goodElements(), waste(4, 36)], "waste-boundary")).toBe("pass");
    expect(status([...goodElements(), waste(3.5, 36)], "waste-boundary")).toBe("fail");
  });
  test("10 m from own windows, a blank wall does not count", () => {
    expect(status([...goodElements(), waste(7, 24)], "waste-windows")).toBe("pass");
    expect(status([...goodElements(), waste(9, 24)], "waste-windows")).toBe("fail");
    expect(status([...change("house", { openings: ["right"] }), waste(9, 24)], "waste-windows")).toBe("pass");
  });
});

describe("zoning plan", () => {
  test("building line", () => {
    expect(status(change("house", { y: 11 }), "building-line")).toBe("pass");
    expect(status(change("house", { y: 10.5 }), "building-line")).toBe("fail");
  });
  test("a building in a zone that excludes it", () => {
    const zones = ["1MN", "2ZP"].map((symbol, i) => ({ plan: "7", symbol, description: "", polygon: [rectangle(7 + i * 26, 20, 26, 80, 0)] }));
    const card = squareCard({ zones, buildingLines: [] });
    expect(status(change("house", { x: 13 }), "building-line", { card })).toBe("pass");
    expect(status(change("house", { x: 28 }), "building-line", { card })).toBe("fail");
    expect(areaOf(buildableArea(card, 0.01, skill.rules.zones))).toBeCloseTo(20 * 40, -1);
  });
  test("a building line that cuts a corner counts, however short", () => {
    for (const chord of [2, 9, 11]) {
      const k = chord / Math.SQRT2;
      const card = squareCard({ buildingLines: [{ plan: "7", kind: "", points: [[35 - k, -5], [45, 5 + k]] }] });
      expect(1600 - areaOf(planArea(card))).toBeCloseTo((k * k) / 2, 0);
    }
  });
  test("green area counts paving outside the zone polygons", () => {
    const card = squareCard({ zones: [{ plan: "7", symbol: "1MN", description: "", polygon: [rectangle(26, 20, 28, 80, 0)] }] });
    const paving: LayoutElement = { id: "d", kind: "drive", label: "Dojazd", x: 6, y: 20, width: 12, depth: 40, rotation: 0 };
    expect(run([paving], { card }).metrics.green).toBeCloseTo(70, 6);
  });
  test("a road zone counts neither as plot nor as paving", () => {
    const card = squareCard({ zones: [{ plan: "7", symbol: "1MN", description: "", polygon: [rectangle(20, 25, 40, 30, 0)] }, { plan: "7", symbol: "1KDG", description: "", polygon: [rectangle(20, 5, 40, 10, 0)] }] });
    const paving: LayoutElement = { id: "d", kind: "drive", label: "Dojazd", x: 20, y: 10, width: 12, depth: 20, rotation: 0 };
    expect(run([paving], { card }).metrics.green).toBeCloseTo(90, 6);
  });
  test("a value that is not the quoted one is an assumption", () => {
    const quoted = { key: "maxCoverage" as const, value: 30, quote: "maksimum 30 %", page: 1, verified: true };
    const source = (over: Partial<Zoning["values"]>) => get(run(goodElements(), { zoning: { ...zoning(over), quotes: [quoted] } }).results, "plan-coverage")!.source;
    expect(source({})).toBe("plan nr 7");
    expect(source({ maxCoverage: 90 })).toBe("założenie użytkownika");
  });
  test("coverage, ratio, green area and height", () => {
    const one = (id: string, over: Partial<Zoning["values"]>) => status(goodElements(), id, { zoning: zoning(over) });
    expect([one("plan-coverage", { maxCoverage: 7.5 }), one("plan-coverage", { maxCoverage: 7.4 })]).toEqual(["pass", "fail"]);
    expect([one("plan-ratio", { maxFloorAreaRatio: 0.15 }), one("plan-ratio", { maxFloorAreaRatio: 0.14 })]).toEqual(["pass", "fail"]);
    expect([one("plan-green", { minGreen: 85 }), one("plan-green", { minGreen: 86 })]).toEqual(["pass", "fail"]);
    expect([one("plan-height", { maxHeight: 8 }), one("plan-height", { maxHeight: 7.9 })]).toEqual(["pass", "fail"]);
  });
  test("an unknown limit is reported as something to verify", () => expect(status(goodElements(), "plan-coverage", { zoning: zoning({ maxCoverage: null }) })).toBe("verify"));
  test("parking spaces per dwelling and per usable area", () => {
    expect(status(goodElements(), "parking-count", { zoning: zoning({ parkingPerDwelling: 2 }) })).toBe("pass");
    expect(status(goodElements(), "parking-count", { zoning: zoning({ parkingPerDwelling: 2.1 }) })).toBe("fail");
    expect(run(change("house", { width: 20, depth: 20, storeys: 1 }), { use: service }).metrics.requiredSpaces).toBe(8);
  });
  test("the zone excludes a use", () => {
    expect(status(goodElements(), "zone-use", { use: service })).toBe("fail");
    expect(status(goodElements(), "zone-use")).toBeUndefined();
  });
  test("mixed symbols", () => {
    const card = (symbol: string) => squareCard({ zones: [{ plan: "7", symbol, description: "", polygon: [rectangle(20, 20, 80, 80, 0)] }] });
    expect(zoneAllows(card("2.8MN,U"), ["U"])).toBe(true);
    expect(zoneAllows(card("10MNW-U"), ["MN"])).toBe(false);
    expect(zoneAllows(card("14U"), ["U"])).toBe(true);
    const typedIn = (zone: string) => ({ ...squareCard(), localPlan: { plan: "7", zone, title: "", documentUrl: null } });
    for (const typed of ["3 MN", "3. MN", "3mn", "3 mn", " MN", "1.2MN", "MN/U"]) expect([typed, zoneAllows(typedIn(typed), ["MN"])]).toEqual([typed, true]);
    for (const other of ["MNU", "KDW", "3 KDW", "U-1", "3 MNu", "KDW MN"]) expect([other, zoneAllows(typedIn(other), ["MN"])]).toEqual([other, false]);
    expect(zoneAllows(typedIn("U-1"), ["U"])).toBe(true);
  });
});

describe("missing data is never a rule that is met", () => {
  const house = (missing: keyof LayoutElement) => goodElements().map((e) => {
    if (e.id !== "house") return e;
    const { [missing]: _, ...rest } = e;
    return rest as LayoutElement;
  });
  const waste: LayoutElement = { id: "w", kind: "waste", label: "Odpady", x: 7, y: 24, width: 2, depth: 2, rotation: 0 };
  const failed = (...sources: SourceName[]) => sources.map((source) => ({ source, message: "HTTP 500" }));
  const generalPlan: ParcelSources["generalPlan"] = { zone: "1SJ", symbol: "SJ", since: "", share: 1, infillArea: null, maxFloorAreaRatio: 1, maxCoverage: 30, maxHeight: 10, minGreen: 40 };

  test("a building without height, windows or storeys", () => {
    const card = squareCard({ generalPlan });
    expect(["plan-height", "general-plan-height"].map((id) => status(house("height"), id, { card }))).toEqual(["verify", "verify"]);
    expect(["boundary-opening", "waste-windows"].map((id) => status([...house("openings"), waste], id))).toEqual(["verify", "verify"]);
    expect(status(house("openings").map((e) => (e.kind === "parking" ? { ...e, width: 7.5, spaces: 3 } : e)), "parking-own")).toBe("verify");
    expect(status(house("storeys"), "plan-ratio")).toBe("verify");
  });
  test("a building with blank walls only is known", () => {
    const rule = get(run(change("house", { openings: [] })).results, "boundary-opening")!;
    expect(rule.status).toBe("pass");
    expect(rule.detail).not.toContain("drogi");
  });
  test("a breach that is certain still fails", () => {
    expect(status([...house("height"), { ...goodElements()[0]!, id: "h2", height: 11 }], "plan-height")).toBe("fail");
  });
  test("plan layers that did not load", () => {
    for (const card of [
      squareCard({ buildingLines: [], failures: failed("buildingLines") }),
      squareCard({ zones: [], failures: failed("zones") }),
      squareCard({ zones: [] }),
      squareCard({ localPlans: [], zones: [], failures: failed("localPlans") }),
      squareCard({ buildingLines: [{ plan: "7", kind: "", points: [[-5, 6], [20, 6]] }] }),
    ]) expect(status(goodElements(), "building-line", { card })).toBe("verify");
    expect(status(goodElements(), "zone-use", { card: squareCard({ zones: [] }) })).toBe("verify");
    expect(status(goodElements(), "general-plan", { card: squareCard({ failures: failed("generalPlan") }) })).toBe("verify");
  });
  test("the building register did not load", () => {
    const card = squareCard({ failures: failed("buildings") });
    expect(["existing", "parking-neighbours", "waste-neighbours"].map((id) => status([...goodElements(), waste], id, { card }))).toEqual(["verify", "verify", "verify"]);
  });
});

describe("general plan", () => {
  const generalPlan: ParcelSources["generalPlan"] = { zone: "1SJ", symbol: "SJ", since: "2026-07-15", share: 1, infillArea: null, maxFloorAreaRatio: 0.1, maxCoverage: 30, maxHeight: 10, minGreen: 40 };
  test("with a local plan in force a breach is a discrepancy to settle", () => expect(status(goodElements(), "general-plan-ratio", { card: squareCard({ generalPlan }) })).toBe("verify"));
  test("without a local plan it is a failure", () => expect(status(goodElements(), "general-plan-ratio", { card: squareCard({ generalPlan, localPlans: [] }) })).toBe("fail"));
});

describe("company standards", () => {
  const only = (rule: CompanyRule, elements: LayoutElement[]) =>
    get(checkLayout(squareCard(), zoning(), { ...skill.rules, rules: [rule] }, { access: null }, layoutOf(elements), brief).results, "company-0")!.status;
  const cases: [CompanyRule, LayoutElement[]][] = [
    [{ type: "required", kinds: ["terrace"] }, without("terrace")],
    [{ type: "count", kind: "building", max: 1 }, [...goodElements(), { ...goodElements()[0]!, id: "h2" }]],
    [{ type: "size", kind: "drive", minWidth: 3 }, change("drive", { width: 2.5 })],
    [{ type: "footprint", min: 80, max: 180 }, change("house", { width: 7, depth: 7 })],
    [{ type: "storeys", min: 1, max: 2 }, change("house", { storeys: 3 })],
    [{ type: "dwellings", min: 1, max: 1 }, change("house", { dwellings: 2 })],
    [{ type: "parking-space", width: 2.5, depth: 5 }, change("parking", { spaces: 3 })],
    [{ type: "min-distance", from: "parking", to: "building", value: 3 }, change("parking", { x: 13 })],
    [{ type: "max-distance", from: "terrace", to: "building", value: 0.2 }, change("terrace", { y: 28 })],
  ];
  for (const [rule, broken] of cases)
    test(rule.type, () => expect([only(rule, goodElements()), only(rule, broken)]).toEqual(["pass", "fail"]));
});

test("the buildable area keeps the distance to neighbours and follows the building line", () => {
  expect(areaOf(buildableArea(squareCard(), 4))).toBeCloseTo(32 * 30, 0);
});

describe("what the brief and the reading of the plan say", () => {
  test("the wanted floor area counts all storeys of new buildings", () => {
    expect(status(goodElements(), "floor-area")).toBeUndefined();
    expect(status(goodElements(), "floor-area", { brief: { minArea: 240 } })).toBe("pass");
    expect(status(goodElements(), "floor-area", { brief: { minArea: 250 } })).toBe("fail");
    expect(status(change("house", { storeys: undefined }), "floor-area", { brief: { minArea: 100 } })).toBe("verify");
  });
  test("a form of building that the plan does not name has to be verified", () => {
    const allowing = (...allowedBuildings: string[]) => ({ zoning: { ...zoning(), allowedBuildings } });
    expect(status(goodElements(), "building-form", allowing("bliźniacza"))).toBe("verify");
    for (const name of ["wolno stojąca", "wolnostojąca", "budynki wolno-stojące"])
      expect(status(goodElements(), "building-form", allowing("bliźniacza", name))).toBeUndefined();
    expect(status(goodElements(), "building-form")).toBeUndefined();
  });
  test("a parking rate read for another use cannot pass", () => {
    const read = (rateUse?: string): Zoning => ({ ...zoning(), rateUse, quotes: [{ key: "parkingPer1000", value: 25, quote: "25 miejsc", page: 1, verified: true }] });
    const elements = change("parking", { spaces: 20 });
    const parking = (z: Zoning, buildingType: string, list = elements) => status(list, "parking-count", { use: service, zoning: z, brief: { buildingType } });
    expect(parking(read("sklep"), "sklep")).toBe("pass");
    expect(parking(read("sklep"), "biuro")).toBe("verify");
    expect(parking(read(), "")).toBe("verify");
    expect(parking(read("sklep"), "biuro", goodElements())).toBe("fail");
    expect(parking({ ...zoning(), rateUse: "sklep" }, "biuro")).toBe("pass");
  });
});

test("a plot in several zones of the plan passes no rule of the plan by itself", () => {
  const card = squareCard();
  const mixed = { ...card, localPlan: { ...card.localPlan!, zoneShare: 60 } };
  const plan = (c: ParcelCard) => run(goodElements(), { card: c }).results.filter((r) => r.level === "plan");
  expect(plan(card).some((r) => r.status === "pass")).toBe(true);
  expect(plan(mixed).filter((r) => r.status === "pass")).toEqual([]);
  expect(get(plan(mixed), "zone-use")).toMatchObject({ status: "verify" });
  expect(get(run(change("house", { height: 99 }), { card: mixed }).results, "plan-height")?.status).toBe("fail");
});
