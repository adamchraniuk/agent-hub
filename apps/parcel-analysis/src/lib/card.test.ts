import { describe, expect, test } from "bun:test";
import { squareCard } from "@/testing/cards";
import { demoCard, demoSources } from "@/testing/demo";
import { buildCard } from "./card";
import { DEMO_PARCELS } from "./demo";
import { areaOf, bounds, type Polygon, rectangle } from "./geo/polygon";
import { parseGmlPolygons, parseWktPolygons } from "./sources/parse";
import { planArea } from "./rules/check";
import type { ParcelCard } from "./types";

const gaps = (card: ParcelCard) => card.gaps.map((g) => g.id);

describe("demo parcels", () => {
  const expected: Record<string, { area: number; sides: number[]; zone: string }> = {
    "326201_1.2010.9/36": { area: 2389.8, sides: [30.8, 11.08, 63.94, 33.47, 18.18, 49.59], zone: "1MN" },
    "326201_1.4119.16/9": { area: 1038.9, sides: [20.52, 50.19, 20.92, 50.16], zone: "3MNW" },
    "326201_1.4209.93/7": { area: 3290, sides: [36.57, 71, 23.15, 60.85, 6.62, 33.5, 6.53], zone: "D.W.1602.U,MN" },
    "326201_1.4114.111/4": { area: 1489.9, sides: [30.6, 3, 44.27, 3.99, 24.52, 4.48, 47.68], zone: "" },
  };
  for (const { id } of DEMO_PARCELS)
    test(`${id}: area and sides agree with ULDK in EPSG:2176`, () => {
      const card = demoCard(id);
      const want = expected[id]!;
      expect(Math.abs(card.measurements.area - want.area)).toBeLessThan(0.15);
      card.measurements.sides.forEach((s, i) => expect(Math.abs(s.length - want.sides[i]!)).toBeLessThan(0.015));
      expect(card.localPlan?.zone ?? "").toBe(want.zone);
      expect(card.edges.some((e) => e.road)).toBe(true);
    });

  test("9/36: the strip in front of the building line read from the drawing is left out of the buildable part", () => {
    const card = demoCard("326201_1.2010.9/36");
    expect(areaOf(planArea(card))).toBeLessThan(card.measurements.area * 0.85);
    expect(gaps(card)).toContain("read-from-drawing");
    expect(gaps(card)).not.toContain("open-line");
  });
  test("the same plot before its drawing is read has no zone, and says where the zone is", () => {
    const card = buildCard(demoSources("326201_1.2010.9/36"), true);
    expect(card.localPlan).toMatchObject({ plan: "0790", zone: "", drawing: true });
    expect(gaps(card)).toContain("no-zone");
  });
  test("111/4: no plan in force", () => {
    const card = demoCard("326201_1.4114.111/4");
    expect(card.localPlan).toBeNull();
    expect(gaps(card)).toContain("no-local-plan");
    expect(gaps(card)).toContain("current-use");
  });
});

test("the strip for a planned road is left out of the buildable part, and a draft plan is kept apart", () => {
  const saved = demoSources("326201_1.4119.16/9");
  const { minX, minY, maxX, maxY } = bounds(saved.polygon[0]!);
  const part = (symbol: string, from: number, to: number) => ({ plan: "0770", symbol, description: "", polygon: [[[minX + (maxX - minX) * from, minY - 1], [minX + (maxX - minX) * to, minY - 1], [minX + (maxX - minX) * to, maxY + 1], [minX + (maxX - minX) * from, maxY + 1]]] as Polygon });
  const card = buildCard({ ...saved, buildingLines: [], zones: [part("3MNW", -0.1, 0.8), part("1KDG", 0.8, 1.1)] }, true);
  expect(card.zones.map((z) => [z.symbol, z.road])).toEqual([["3MNW", false], ["1KDG", true]]);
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
