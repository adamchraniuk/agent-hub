import { afterAll, afterEach, expect, spyOn, test } from "bun:test";
import { extractText, getDocumentProxy } from "unpdf";
import { goodElements, layoutOf, squareCard, zoning } from "@/testing/cards";
import { buildCard } from "../card";
import { toPdf } from "../export/pdf";
import { bounds, type Point } from "../geo/polygon";
import { projectPolygon } from "../geo/projection";
import { emptyProject } from "../project";
import { loadSkills } from "../skills";
import { fetchParcel } from "./fetchParcel";

/** Precinct 9999 does not exist. The only city with a service of its own for zones and building lines is Białystok. */
const CITY_PLOT = "206101_1.9999.1";
const network = spyOn(globalThis, "fetch");
afterEach(() => { network.mockReset(); });
afterAll(() => { network.mockRestore(); });

const national: [Point, Point, Point, Point] = [[780_000, 590_000], [780_030, 590_000], [780_030, 590_040], [780_000, 590_040]];
const b = bounds(projectPolygon([national], "EPSG:2180", "EPSG:2179")[0]!);
const feature = (type: string, coordinates: unknown, properties: object) => ({ type: "Feature", geometry: { type, coordinates }, properties });
const box = (minX: number, minY: number, maxX: number, maxY: number) => [[[minX, minY], [maxX, minY], [maxX, maxY], [minX, maxY], [minX, minY]]];
const LAYERS: Record<string, object[]> = {
  "Użytki_gruntowe/FeatureServer/0": [feature("Polygon", box(b.minX - 5, b.minY - 12, b.maxX + 5, b.minY), { klas_uz: "dr" })],
  "Plany_zagospodarowania/FeatureServer/4": [feature("Polygon", box(b.minX - 9, b.minY - 9, b.maxX + 9, b.maxY + 9), { numer_plan: "7", jedn_symbl: " 1MN ", opis_funkc: "domy" })],
  "Plany_zagospodarowania/FeatureServer/2": [feature("LineString", [[b.minX - 9, b.minY + 6], [b.maxX + 9, b.minY + 6]], { numer: "7", layer: "nieprzekraczalna" })],
};
function services(id: string) {
  const asked: string[] = [];
  network.mockImplementation((async (input: unknown) => {
    const url = decodeURIComponent(String(input));
    asked.push(url);
    const ring = [...national, national[0]];
    if (url.includes("uldk")) return new Response(`0\n${id}|Test|Miasto (miasto)|SRID=2180;POLYGON((${ring.map((p) => p.join(" ")).join(",")}))`);
    if (url.includes("nmt")) return new Response("150.1");
    if (url.includes("arcgis")) return new Response(JSON.stringify({ type: "FeatureCollection", features: Object.entries(LAYERS).find(([layer]) => url.includes(layer))![1] }));
    if (url.includes("dzialki")) return new Response(`<wfs:FeatureCollection><wfs:member><ms:ID_DZIALKI>${id}</ms:ID_DZIALKI></wfs:member></wfs:FeatureCollection>`);
    if (url.includes("AktPlanowania") && !url.includes("hits")) return new Response(`<wfs:FeatureCollection><wfs:member><app-mpzp:lokalnyId>7TEST</app-mpzp:lokalnyId><app-mpzp:tytul>Plan</app-mpzp:tytul><app-mpzp:legal xlink:href="x/ProcessStepGeneralValue/legalForce"/><gml:Polygon><gml:exterior><gml:LinearRing><gml:posList>${ring.flat().join(" ")}</gml:posList></gml:LinearRing></gml:exterior></gml:Polygon></wfs:member></wfs:FeatureCollection>`);
    return new Response('<wfs:FeatureCollection numberMatched="1"></wfs:FeatureCollection>');
  }) as unknown as typeof fetch);
  return asked;
}

test("in the city with its own service the zone, the building line and the road come from there", async () => {
  services(CITY_PLOT);
  const sources = await fetchParcel(CITY_PLOT);
  expect([sources.failures, sources.unavailable]).toEqual([[], []]);
  const card = buildCard(sources, false);
  expect(card.localPlan).toMatchObject({ plan: "7", zone: "1MN" });
  expect(card.zones).toMatchObject([{ symbol: "1MN", description: "domy" }]);
  expect(card.buildingLines).toHaveLength(1);
  expect(card.edges.some((e) => e.road)).toBe(true);
});

test("a plot of any other city never asks that service", async () => {
  const asked = services("326201_1.9999.1");
  const sources = await fetchParcel("326201_1.9999.1");
  expect(asked.some((url) => url.includes("arcgis"))).toBe(false);
  expect(sources.unavailable).toEqual(expect.arrayContaining(["zones", "buildingLines"]));
});

test("the PDF names that city among its sources only for a plot there", async () => {
  const skill = (await loadSkills()).find((s) => s.id === "detached-house")!;
  const sourcesIn = async (id: string) => {
    const file = await toPdf({ card: squareCard({ id }), project: { ...emptyProject(id, skill.id), zoning: zoning() }, skill, variant: { layout: layoutOf(goodElements()), corrections: 0, edited: false } });
    return (await extractText(await getDocumentProxy(file), { mergePages: true })).text;
  };
  expect(await sourcesIn(CITY_PLOT)).toContain("Urząd Miejski w Białymstoku");
  const other = await sourcesIn("326201_1.9999.1");
  expect(other).toContain("Rejestr Urbanistyczny.");
  expect(other).not.toContain("Białym");
});
