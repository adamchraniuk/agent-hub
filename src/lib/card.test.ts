import { describe, expect, test } from "bun:test";
import { squareCard } from "@/testing/cards";
import { buildCard } from "./card";
import { DEMO_PARCELS, fixtureName } from "./demo";
import { areaOf, bounds, type Polygon, rectangle } from "./geo/polygon";
import { parseGmlPolygons, parseWktPolygons } from "./sources/parse";
import { planArea } from "./rules/check";
import type { ParcelCard, ParcelSources } from "./types";

const demo = async (id: string): Promise<ParcelCard> => buildCard(await Bun.file(`fixtures/parcels/${fixtureName(id)}.json`).json(), true);
const gaps = (card: ParcelCard) => card.gaps.map((g) => g.id);

describe("demo parcels", () => {
  const expected: Record<string, { area: number; sides: number[]; zone: string }> = {
    "206101_1.0013.366/46": { area: 1911.8, sides: [3.06, 52.25, 45.25, 49, 19.31, 0.31, 10.26, 20.02, 4.39, 6.27, 0.24, 0.04], zone: "1.3MN,U,ZP" },
    "206101_1.0002.506/19": { area: 1225.6, sides: [22.04, 34.56, 19.35, 56.44, 22.76], zone: "1.8MN" },
    "206101_1.0018.71/6": { area: 3574.5, sides: [8.09, 12.5, 41, 75.8, 58.93, 1.69, 2.03, 0.58, 0.87, 1.2, 3.57, 40.4], zone: "4.8P,U" },
    "206101_1.0014.1670/15": { area: 1529.3, sides: [66.21, 24.12, 41.29, 15, 4.07, 24.92], zone: "" },
  };
  for (const { id } of DEMO_PARCELS)
    test(`${id}: area and sides agree with ULDK in EPSG:2179`, async () => {
      const card = await demo(id);
      const want = expected[id]!;
      expect(Math.abs(card.measurements.area - want.area)).toBeLessThan(0.15);
      card.measurements.sides.forEach((s, i) => expect(Math.abs(s.length - want.sides[i]!)).toBeLessThan(0.015));
      expect(card.localPlan?.zone ?? "").toBe(want.zone);
      expect(card.edges.some((e) => e.road)).toBe(true);
    });

  test("71/6: the strip in front of the building lines is left out of the buildable part", async () => {
    const card = await demo("206101_1.0018.71/6");
    expect(areaOf(planArea(card))).toBeLessThan(card.measurements.area * 0.85);
    expect(gaps(card)).toContain("open-line");
  });
  test("1670/15: no plan in force", async () => {
    const card = await demo("206101_1.0014.1670/15");
    expect(card.localPlan).toBeNull();
    expect(gaps(card)).toContain("no-local-plan");
    expect(gaps(card)).toContain("current-use");
  });
});

test("the strip for a planned road is left out of the buildable part, and a draft plan is kept apart", async () => {
  const saved = (await Bun.file("fixtures/parcels/206101_1.0002.506-19.json").json()) as ParcelSources;
  const { minX, minY, maxX, maxY } = bounds(saved.polygon[0]!);
  const part = (symbol: string, from: number, to: number) => ({ plan: "84", symbol, description: "", polygon: [[[minX + (maxX - minX) * from, minY - 1], [minX + (maxX - minX) * to, minY - 1], [minX + (maxX - minX) * to, maxY + 1], [minX + (maxX - minX) * from, maxY + 1]]] as Polygon });
  const card = buildCard({ ...saved, buildingLines: [], zones: [part("1.8MN", -0.1, 0.8), part("1KDG", 0.8, 1.1)] }, true);
  expect(card.zones.map((z) => [z.symbol, z.road])).toEqual([["1.8MN", false], ["1KDG", true]]);
  expect(areaOf(planArea(card))).toBeLessThan(card.measurements.area * 0.95);
  const draft = buildCard({ ...saved, zones: [], localPlans: [{ ...saved.localPlans[0]!, inForce: false }] }, true);
  expect([draft.localPlan, draft.drafts.length, gaps(draft).includes("no-local-plan")]).toEqual([null, 1, true]);
});

describe("gaps", () => {
  test("a failed source is a gap, and nothing is concluded from it", () => {
    const card = squareCard({ failures: [{ source: "localPlans", message: "HTTP 500" }], localPlans: [], zones: [] });
    expect(gaps(card)).toContain("failure-localPlans");
    expect(gaps(card)).not.toContain("no-local-plan");
  });
  test("a line along the boundary is not one that ends inside", () => expect(gaps(squareCard({ buildingLines: [{ plan: "7", kind: "", points: [[0, 0], [20, 0]] }] }))).not.toContain("open-line"));
  test("a line listed twice cuts once", () => {
    const line = { plan: "7", kind: "", points: [[-10, 6], [50, 6]] as [number, number][] };
    expect(gaps(squareCard({ buildingLines: [line, line] }))).not.toContain("open-line");
  });
  test("a short line that ends inside the parcel", () => expect(gaps(squareCard({ buildingLines: [{ plan: "7", kind: "", points: [[-5, 6], [3, 6]] }] }))).toContain("open-line"));
  test("no road next to the parcel", () => expect(gaps(squareCard({ landUse: [] }))).toContain("no-road"));
  test("a building line that ends inside the parcel", () => expect(gaps(squareCard({ buildingLines: [{ plan: "7", kind: "", points: [[-5, 6], [20, 6]] }] }))).toContain("open-line"));
});

test("a side that touches a road only partly is split", () => {
  const card = squareCard({ landUse: [{ code: "dr", polygon: [rectangle(10, -5, 20, 10, 0)] }] });
  const south = card.edges.filter((e) => e.segment.every((p) => p[1] < 0.01));
  expect(south.map((e) => e.road).toSorted()).toEqual([false, true]);
});

describe("parsing", () => {
  test("WKT with SRID, MULTIPOLYGON and a hole", () => {
    expect(parseWktPolygons("SRID=2180;POLYGON((0 0,4 0,4 4,0 0))")).toEqual([[[[0, 0], [4, 0], [4, 4]]]]);
    expect(parseWktPolygons("MULTIPOLYGON(((0 0,9 0,9 9,0 0),(5 1,6 1,6 2,5 1)))")[0]).toHaveLength(2);
  });
  test("EGiB lists northing first", () => {
    const gml = "<gml:Polygon><gml:exterior><gml:LinearRing><gml:posList>10 1 10 2 20 2 10 1</gml:posList></gml:LinearRing></gml:exterior></gml:Polygon>";
    expect(parseGmlPolygons(gml, true)[0]![0]).toEqual([[1, 10], [2, 10], [2, 20]]);
    expect(parseGmlPolygons(gml, false)[0]![0]![0]).toEqual([10, 1]);
  });
});
