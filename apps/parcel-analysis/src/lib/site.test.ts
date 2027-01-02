import { beforeAll, describe, expect, test } from "bun:test";
import { squareCard, squareSources, zoning } from "@/testing/cards";
import { demoCard, demoPart, siteLayout } from "@/testing/demo";
import { DEMO_BESIDE } from "./demo";
import { classifyEdges, plotArea, withUser } from "./card";
import { join, type Joined, sharedLength } from "./geo/join";
import { area, dist, type Point, type Polygon, rectangle } from "./geo/polygon";
import { checkLayout, zoneAllows } from "./rules/check";
import { plotNumbers } from "./parcelId";
import { buildSiteCard, missingPlots, mixedPlots, plotsOf, type SitePart, SiteRefused, siteTitle } from "./site";
import { loadSkills, type Skill } from "./skills";
import type { LayoutElement, ParcelCard, ParcelSources, Zoning } from "./types";
import { planAreas } from "./zoneAreas";
import { describeTask } from "./agent/layout";

const NARROW = "326201_1.4119.16/9";
const box = (x: number, y: number, width: number, depth: number): Polygon => [[[x, y], [x + width, y], [x + width, y + depth], [x, y + depth]]];
const joined = (...polygons: Polygon[]): Joined => {
  const result = join(polygons.map((polygon, i) => ({ id: String(i), polygon })));
  if ("apart" in result) throw new Error(`apart: ${result.apart}`);
  return result;
};
const apart = (...polygons: Polygon[]) => join(polygons.map((polygon, i) => ({ id: String(i), polygon })));
const total = (lines: Joined["lines"]) => lines.reduce((sum, [a, b]) => sum + dist(a, b), 0);

describe("joining outlines", () => {
  test("two and three plots, also when the middle one comes last", () => {
    const two = joined(box(0, 0, 10, 20), box(10, 0, 10, 20));
    expect([area(two.polygon), total(two.lines), two.closed, two.overlap]).toEqual([400, 20, 0, 0]);
    const three = joined(box(0, 0, 10, 20), box(20, 0, 10, 20), box(10, 0, 10, 20));
    expect([area(three.polygon), total(three.lines), three.lines.length]).toEqual([600, 40, 2]);
  });

  test("the ends of an inner line stay corners of the outline", () => {
    const { polygon } = joined(box(0, 0, 10, 20), box(10, 0, 10, 20));
    for (const end of [[10, 0], [10, 20]] as Point[]) expect(polygon[0]!.some((p) => dist(p, end) < 1e-6)).toBe(true);
  });

  test("a plot beside a part of a longer side", () => {
    const { polygon, lines } = joined(box(0, 0, 10, 30), box(10, 5, 10, 10));
    expect([area(polygon), total(lines)]).toEqual([400, 10]);
  });

  test("outlines from two registers, a few centimetres off", () => {
    for (const off of [-0.04, 0.04]) {
      const { polygon, lines, closed } = joined(box(0, 0, 10, 20), [[[10 + off, 0.02], [20, 0], [20, 20], [10 + off, 19.98]]]);
      expect(polygon).toHaveLength(1);
      expect(area(polygon)).toBeCloseTo(400, 0);
      expect(total(lines)).toBeCloseTo(20, 1);
      expect(closed).toBe(0);
    }
  });

  test("a touch at a corner, less than a metre, a gap and a road between do not join", () => {
    expect(apart(box(0, 0, 10, 10), box(10, 10, 10, 10))).toMatchObject({ apart: "1", distance: 0 });
    expect(apart(box(0, 0, 10, 10), box(10, 9.5, 10, 10))).toMatchObject({ apart: "1", distance: 0 });
    expect(apart(box(0, 0, 10, 10), box(11, 0, 10, 10))).toMatchObject({ apart: "1", distance: 1 });
  });

  test("a small hole is closed, a large one stays and has a boundary", () => {
    const ring = (hole: number) => [box(0, 0, 30, 10), box(0, 10, 10, 10), box(10 + hole, 10, 20 - hole, 10), box(0, 20, 30, 10)];
    const sliver = joined(...ring(0.08));
    expect(sliver.polygon).toHaveLength(1);
    expect(sliver.closed).toBeCloseTo(0.8, 5);
    const large = joined(...ring(5));
    expect(large.polygon).toHaveLength(2);
    expect(area(large.polygon)).toBeCloseTo(850, 5);
    const inHole = classifyEdges(large.polygon, []).filter((e) => e.segment.every(([x, y]) => x >= 10 && x <= 15 && y >= 10 && y <= 20));
    expect(inHole.reduce((sum, e) => sum + dist(...e.segment), 0)).toBeCloseTo(30, 5);
    for (const { segment: [a, b], normal } of inHole) {
      const [x, y] = [(a[0] + b[0]) / 2 + normal[0], (a[1] + b[1]) / 2 + normal[1]];
      expect(x > 10 && x < 15 && y > 10 && y < 20).toBe(true);
    }
  });

  test("an overlap is counted once", () => {
    const { polygon, overlap } = joined(box(0, 0, 10, 20), box(9.5, 0, 10.5, 20));
    expect(area(polygon)).toBeCloseTo(400, 5);
    expect(overlap).toBeCloseTo(10, 5);
  });

  test("the length of a shared boundary", () => {
    expect(sharedLength(box(0, 0, 10, 20), box(10, 5, 10, 30))).toBeCloseTo(15, 0);
    expect(sharedLength(box(0, 0, 10, 20), box(10, 20, 10, 10))).toBeLessThan(1);
  });
});

test("names of a site", () => {
  expect(plotNumbers(["326201_1.4119.16/9", "326201_1.4119.16/10"])).toEqual(["16/9", "16/10"]);
  expect(plotNumbers(["326201_1.4119.16/9", "326201_1.4120.16/9"])).toEqual(["4119.16/9", "4120.16/9"]);
  expect(siteTitle([NARROW])).toBe(`Działka ${NARROW}`);
  expect(siteTitle([NARROW, DEMO_BESIDE])).toBe("Teren: działki 16/9, 16/10");
  expect(plotsOf({ parcelId: "a" })).toEqual(["a"]);
  expect(plotsOf({ parcelId: "a", plots: ["a", "b"] })).toEqual(["a", "b"]);
});

describe("the card of a site", () => {
  const card = buildSiteCard([demoPart(NARROW), demoPart(DEMO_BESIDE)]);

  test("two saved plots make one outline in the coordinates of the main one", () => {
    const alone = demoCard(NARROW);
    expect(card.id).toBe(NARROW);
    expect(card.origin).toEqual(alone.origin);
    expect(card.measurements.area).toBeCloseTo(alone.measurements.area + demoCard(DEMO_BESIDE).measurements.area, 1);
    expect(card.registeredArea).toBe(2077);
    expect(card.plots.map((p) => [p.id, p.zone, p.general?.zone])).toEqual([[NARROW, "3MNW", "765SJ"], [DEMO_BESIDE, "3MNW", "765SJ"]]);
    expect(card.joins.reduce((sum, [a, b]) => sum + dist(a, b), 0)).toBeCloseTo(50.2, 0);
    expect(card.landUse.reduce((sum, u) => sum + u.share, 0)).toBeCloseTo(1, 2);
    expect(card.localPlan).toMatchObject({ plan: "0770", zone: "3MNW" });
    expect(card.neighbours.some((n) => n.id === NARROW || n.id === DEMO_BESIDE)).toBe(false);
    expect(new Set(card.neighbours.map((n) => JSON.stringify(n))).size).toBe(card.neighbours.length);
    expect(card.around.map((p) => [p.id.split(".").at(-1), p.road])).toEqual([["16/8", false], ["16/11", false], ["16/7", false], ["15", true]]);
    expect(card.gaps.map((g) => g.id)).toContain("one-site");
    expect(mixedPlots(card)).toEqual({ plan: false, general: false });
  });

  test("a main plot to the east gives negative coordinates, not moved ones", () => {
    const east = buildSiteCard([demoPart(DEMO_BESIDE), demoPart(NARROW)]);
    expect(east.origin).toEqual(demoCard(DEMO_BESIDE).origin);
    expect(Math.min(...east.polygon[0]!.map((p) => p[0]))).toBeLessThan(-10);
    expect(east.measurements.area).toBeCloseTo(card.measurements.area, 3);
  });

  test("a single plot is as before, with itself as its only plot", () => {
    const alone = demoCard(NARROW);
    expect(alone.plots.map((p) => p.id)).toEqual([NARROW]);
    expect(alone.joins).toEqual([]);
    expect(alone.around.map((p) => p.id)).toContain(DEMO_BESIDE);
    expect(alone.gaps.map((g) => g.id)).not.toContain("one-site");
  });

  test("the prompt has the whole outline and says that inner lines are no boundaries", async () => {
    const skill = (await loadSkills()).find((s) => s.id === "detached-house")!;
    const text = describeTask(card, zoning(), skill, { buildingType: "dom", minArea: null, wishes: "" }, { access: null }, skill.variants[0]!);
    expect(text).toContain("a site of 2 plots");
    expect(text).toContain("area 2077 m2");
  });
});

const EAST = "326201_1.0001.2";
/** A plot of the same size, east of the square one. */
const eastOf = (over: Partial<ParcelSources> = {}): ParcelSources => squareSources({ id: EAST, polygon: [rectangle(60, 20, 40, 40, 0)], buildingLines: [], ...over });
const part = (sources: ParcelSources): SitePart => ({ sources, fromFixture: true, reading: null });
const site = (over: Partial<ParcelSources> = {}, main: Partial<ParcelSources> = {}) => buildSiteCard([part(squareSources(main)), part(eastOf(over))]);

describe("plots that differ", () => {
  test("another plan or zone is told and named", () => {
    const other = site({ zones: [], localPlans: [{ id: "8TEST", title: "Drugi", inForce: true, status: "", share: 1, documentUrl: null }] });
    expect(mixedPlots(other).plan).toBe(true);
    expect(other.gaps.find((g) => g.id === "plots-differ")?.detail).toContain("2: plan 8");
  });

  test("a building on this plot and on the next one is told", () => {
    const next = { id: EAST, polygon: eastOf().polygon };
    const around = (x: number) => buildSiteCard([part(squareSources({ neighbours: [next], buildings: [{ id: "b", kind: "m", storeys: 1, polygon: [rectangle(x, 20, 8, 8, 0)] }] }))]).around;
    expect(around(40)).toMatchObject([{ id: EAST, sharesBuilding: true }]);
    expect(around(25)).toMatchObject([{ id: EAST, sharesBuilding: false }]);
  });

  test("a road is told, and does not make the zones differ", () => {
    const road = site({ zones: [], landUse: [{ code: "dr", polygon: [rectangle(60, 20, 40, 40, 0)] }] });
    expect(road.gaps.map((g) => g.id)).toContain("road-in-site");
    expect(mixedPlots(road).plan).toBe(false);
  });

  test("a road plot does not count towards the area that the limits are of", () => {
    const own = plotArea(site({ zones: [] }));
    const road = site({ zones: [], landUse: [{ code: "dr", polygon: [rectangle(60, 20, 40, 40, 0)] }] });
    expect([own, plotArea(road)].map(Math.round)).toEqual([3200, 1600]);
  });

  test("a site that cannot be put together says which plots are missing", () => {
    const { id } = squareSources();
    expect(missingPlots(site(), { parcelId: id, plots: [id, EAST] })).toBe("");
    expect(missingPlots(squareCard(), { parcelId: id, plots: [id, EAST] })).toContain(`Brakuje: ${EAST}`);
  });

  test("what cannot be one site is refused with the reason", () => {
    const refused = (east: Partial<ParcelSources>, main: Partial<ParcelSources> = {}) => { try { site(east, main); } catch (error) { if (error instanceof SiteRefused) return error.message; throw error; } return ""; };
    expect(refused({ polygon: [rectangle(60, 60, 40, 40, 0)] })).toContain("tylko narożnikiem");
    expect(refused({ polygon: [rectangle(80, 20, 40, 40, 0)] })).toContain("nie mają wspólnej granicy");
    expect(refused({ polygon: [rectangle(65, 20, 40, 40, 0)] }, { neighbours: [{ id: "326201_1.0001.3", polygon: [rectangle(42.5, 20, 5, 40, 0)] }] })).toContain("działka 3");
    const ditch = [rectangle(42.5, 20, 5, 40, 0)];
    const apart = (landUse: ParcelSources["landUse"]) => { try { site({ polygon: [rectangle(65, 20, 40, 40, 0)] }, { landUse, neighbours: [{ id: "326201_1.0001.3", polygon: ditch }] }); } catch (error) { return error as SiteRefused; } throw new Error("joined"); };
    expect(apart([]).between).toBe("326201_1.0001.3");
    expect(apart([{ code: "dr", polygon: ditch }])).toMatchObject({ between: undefined, message: expect.stringContaining("rozdziela je droga, działka 3") });
    expect(refused({ crs: "EPSG:2176" })).toContain("strefach układu");
    expect(refused({ polygon: [rectangle(240, 20, 400, 40, 0)] })).toContain("400 m");
  });
});

describe("rules on a site", () => {
  let skill: Skill;
  beforeAll(async () => { skill = (await loadSkills()).find((s) => s.id === "detached-house")!; });
  const house = (x: number, openings: LayoutElement["openings"] = ["front", "back"]): LayoutElement => ({ id: "house", kind: "building", label: "Dom", x, y: 20, width: 12, depth: 10, rotation: 0, storeys: 1, height: 6, dwellings: 1, openings });
  const check = (card: ReturnType<typeof site>, x: number, openings?: LayoutElement["openings"]) => {
    const { results } = checkLayout(card, zoning(), skill.rules, { access: null }, { name: "", priority: "", rationale: "", elements: [house(x, openings)] }, { buildingType: "", minArea: null, wishes: "" });
    return (id: string) => results.find((r) => r.id === id)?.status;
  };

  test("a house across the inner line fits and keeps its distances, and the line is to be verified", () => {
    const joined = check(site(), 40);
    expect([joined("inside"), joined("boundary-wall"), joined("boundary-opening"), joined("inner-boundary")]).toEqual(["pass", "pass", "pass", "verify"]);
    const alone = check(buildSiteCard([part(squareSources())]), 40);
    expect([alone("inside"), alone("boundary-wall"), alone("inner-boundary")]).toEqual(["fail", "fail", undefined]);
  });

  test("near the line: 3 m for a wall, 4 m for one with windows", () => {
    expect(check(site(), 40 - 6 - 3.5, ["right"])("inner-boundary")).toBe("verify");
    expect(check(site(), 40 - 6 - 3.5, [])("inner-boundary")).toBe("pass");
    expect(check(site(), 40 - 6 - 2.5, [])("inner-boundary")).toBe("verify");
    expect(check(site(), 20)("inner-boundary")).toBe("pass");
  });

  test("the outer boundary counts as always", () => {
    expect(check(site(), 72)("boundary-wall")).toBe("fail");
  });

  test("where the zones differ no rule of the plan passes", () => {
    const other = site({ zones: [{ plan: "7", symbol: "2U", description: "", polygon: [rectangle(60, 20, 40, 40, 0)] }] }, { zones: [{ plan: "7", symbol: "1MN", description: "", polygon: [rectangle(20, 20, 40, 40, 0)] }] });
    expect(mixedPlots(other).plan).toBe(true);
    expect([check(other, 20)("plan-coverage"), check(other, 20)("zone-use")]).toEqual(["verify", "verify"]);
    expect(check(site(), 20)("plan-coverage")).toBe("pass");
  });

  test("the saved layout of the demo site breaks nothing", () => {
    const card = buildSiteCard([demoPart(NARROW), demoPart(DEMO_BESIDE)]);
    for (const elements of siteLayout())
      expect(checkLayout(card, zoning({ maxCoverage: 15, maxFloorAreaRatio: 0.3, minGreen: 60, maxHeight: 7.5, parkingPerDwelling: 2 }), skill.rules, { access: null }, { name: "", priority: "", rationale: "", elements }, { buildingType: "", minArea: null, wishes: "" }).results.filter((r) => r.status === "fail")).toEqual([]);
  });

  const zoned = (symbol: string, over: Partial<ParcelSources> = {}) => site({ zones: [], localPlans: [{ id: "8TEST", title: "Drugi", inForce: true, status: "", share: 1, documentUrl: null }], ...over }, { zones: [] });
  const results = (card: ParcelCard, zones: Zoning, elements: LayoutElement[]) => checkLayout(card, zones, skill.rules, { access: null }, { name: "", priority: "", rationale: "", elements }, { buildingType: "", minArea: null, wishes: "" });
  const typed = (east: string) => withUser(zoned(east), { zoneSymbol: "1MN", zoneSymbols: { [EAST]: east }, assumptions: { access: null } });

  test("a typed symbol is of its own plot, and a plot whose zone nobody knows is a zone of its own", () => {
    const card = typed("");
    expect(card.plots.map((p) => p.zone)).toEqual(["1MN", ""]);
    expect(planAreas(card).map((a) => a.zone)).toEqual(["1MN", ""]);
    const plans = (id: string) => [{ id, title: id, inForce: true, status: "", share: 1, documentUrl: null }];
    const two = withUser(site({ polygon: [rectangle(60, 20, 60, 40, 0)], zones: [], localPlans: plans("8TEST") }, { zones: [], localPlans: plans("7TEST") }), { zoneSymbol: "1MN", assumptions: { access: null } });
    expect(two.plots.map((p) => [p.plan, p.zone])).toEqual([["7", "1MN"], ["8", ""]]);
    expect(two.localPlan).toMatchObject({ plan: "8", zone: "" });
  });

  test("the main zone is one in which a plot lies, also when a small part of each plot makes the largest zone", () => {
    const of = (symbol: string, x: number, width: number) => ({ plan: "7", symbol, description: "", polygon: [rectangle(x, 20, width, 40, 0)] });
    const zones = [of("X", 20, 22), of("Y", 42, 36), of("Z", 78, 22)];
    const card = site({ zones }, { zones });
    expect(planAreas(card).map((a) => a.zone)).toContain(card.localPlan!.zone);
  });

  test("each zone has its own limits, counted from its own plots, with the whole site beside", () => {
    const card = typed("2MN");
    const [main, other] = planAreas(card);
    expect([main!.zone, other!.zone, main!.plots.length]).toEqual(["1MN", "2MN", 1]);
    const strict = { ...zoning({ maxCoverage: 30, parkingPerDwelling: 1 }), others: [{ area: other!.id, zoning: zoning({ maxCoverage: 5, maxHeight: 5, parkingPerDwelling: 3 }) }] };
    // 120 m² on the plot of 1600 m² to the east is 7.5% of it and 3.75% of the site.
    const { results: found, metrics } = results(card, strict, [house(60)]);
    const by = (id: string) => found.find((r) => r.id === id);
    expect(by("plan-coverage")).toMatchObject({ status: "verify", detail: expect.stringContaining("0,0%") });
    expect(by(`plan-coverage-${other!.id}`)).toMatchObject({ status: "fail", elements: ["house"], detail: expect.stringMatching(/działka 2 .*7,5%, maksimum 5,0%\. Cały teren: 3,8%/) });
    expect(by(`plan-height-${other!.id}`)?.status).toBe("fail");
    expect(metrics.requiredSpaces).toBe(3);
    expect(results(card, strict, [house(20)]).metrics.requiredSpaces).toBe(1);
  });

  test("limits that nobody read are told, and a building stands only where its zone allows it", () => {
    const card = typed("2U");
    expect(results(card, zoning(), [house(20)]).results.find((r) => r.id === "plan-others")?.detail).toContain("działka 2 (plan 8, strefa 2U)");
    const on = (x: number) => results(card, zoning(), [house(x)]).results.filter((r) => r.status === "fail").map((r) => r.id);
    expect(on(20)).not.toContain("zone-use");
    expect(on(60)).toEqual(expect.arrayContaining(["zone-use", "building-line"]));
    expect(zoneAllows(card, ["U"])).toBe(true);
    expect(zoneAllows(card, ["PP"])).toBe(false);
    expect(describeTask(card, zoning(), skill, { buildingType: "dom", minArea: null, wishes: "" }, { access: null }, skill.variants[0]!)).toContain("The site lies in several zones");
  });

  test("a part without a plan has the values of the general plan as an assumption", () => {
    const general = { zone: "9SJ", symbol: "SJ", profile: "", maxFloorAreaRatio: 0.3, maxHeight: 9, maxCoverage: 20, minGreen: 60, share: 1 } as unknown as ParcelSources["generalPlan"];
    const card = zoned("", { localPlans: [], generalPlan: general });
    expect(card.gaps.map((g) => g.id)).toEqual(expect.arrayContaining(["part-without-plan", "plots-differ"]));
    expect(planAreas(card)[1]).toMatchObject({ plan: null, general: { zone: "9SJ" } });
  });
});
