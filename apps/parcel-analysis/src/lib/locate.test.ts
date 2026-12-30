import { afterEach, describe, expect, test } from "bun:test";
import { buildCard, withUser } from "./card";
import { surveyCrs } from "./geo/projection";
import { coordinates, locateExact, locateQuery, locateTyped } from "./locate";
import { PARCEL_ID, PARCEL_IN_TEXT } from "./parcelId";
import { zoneAllows } from "./rules/check";
import { carriesStreet } from "./sources/streets";
import { readResolution } from "./sources/resolution";
import type { ParcelSources } from "./types";
import type { Point, Polygon } from "./geo/polygon";

const real = globalThis.fetch;
afterEach(() => { globalThis.fetch = real; });
/** Answers of the registers by a part of the decoded address. */
function registers(answers: Record<string, string>) {
  const asked: string[] = [];
  globalThis.fetch = (async (url: string) => {
    const words = decodeURIComponent(String(url).replaceAll("+", " "));
    asked.push(words);
    return new Response(Object.entries(answers).find(([part, body]) => words.includes(part) && words.includes("/uug/") === body.startsWith("{"))?.[1] ?? (words.includes("/uug/") ? '{"type":"address","results":null}' : "-1 brak wyników"));
  }) as never;
  return asked;
}
const plot = (id: string, region = "Pogodno 5", commune = "Szczecin (miasto)") => `${id}|${region}|${commune}|SRID=4326;POLYGON((14.5 53.4,14.6 53.4,14.6 53.5,14.5 53.4))`;
const address = (...rows: object[]) => JSON.stringify({ type: "address", results: Object.fromEntries(rows.map((r, i) => [i + 1, { teryt: "326201", x: "1", y: "2", accuracy: "1", ...r }])) });
const NONE = { city: null, street: null, number: null, precinct: null, plot: null, onlyPlace: true };

test("ids of any municipality, also with a map sheet", () => {
  for (const id of ["326201_1.4119.16/9", "326201_1.2010.9/36", "306401_1.0051.AR_29.2/2", "060110_2.0008.134"]) {
    expect(PARCEL_ID.test(id)).toBe(true);
    expect(PARCEL_IN_TEXT.exec(`Pokaż działkę ${id}, proszę`)?.[0]).toBe(id);
  }
  for (const id of ["../x", "326201_1.2.506", "326201_1.4119.16/9/../x"]) expect(PARCEL_ID.test(id)).toBe(false);
});

test("coordinates in the forms that people paste, in any order, and only in Poland", () => {
  const near = (text: string) => coordinates(text)?.map((n) => Number(n.toFixed(3)));
  for (const text of ["53.4310, 14.5520", "14,5520 53,4310", "53.4310N 14.5520E", "https://www.google.com/maps/@53.4310,14.5520,18z"]) expect(near(text)).toEqual([14.552, 53.431]);
  expect(near(`53°25'51.6"N 14°33'07"E`)).toEqual([14.552, 53.431]);
  for (const text of ["48.8566, 2.3522", "dom 12.5 na 18.2 m", "Lipowa 5"]) expect(coordinates(text)).toBeNull();
});

describe("finding a plot", () => {
  test("by an address, whichever way round it is written", async () => {
    registers({ "address=Szczecin, Lipowa 5": address({ city: "Szczecin", street: "Lipowa", number: "5" }), GetParcelByXY: `0\n${plot("326201_1.2005.5")}` });
    for (const text of ["Szczecin, Lipowa 5", "ul. Lipowa 5, Szczecin", "Lipowa 5 Szczecin", "Lipowa 5, 70-001 Szczecin"]) {
      const { places } = await locateTyped(text);
      expect([text, places.map((p) => p.id), places[0]?.label]).toEqual([text, ["326201_1.2005.5"], "Szczecin, Lipowa 5"]);
    }
    expect((await locateQuery({ ...NONE, city: "Szczecin", street: "Lipowa", number: "5" })).places).toHaveLength(1);
  });
  test("a number that does not exist shows the street, and a street that only looks alike is not taken", async () => {
    registers({ "Lipowa 999": '{"type":"address","results":null}', "Szczecin, Lipowa": JSON.stringify({ type: "street", results: { 1: { city: "Szczecin", street: "Lipowa", teryt: "326201", x: "204509", y: "627553" } } }), Lipna: address({ city: "Szczecin", street: "Lipowa", number: "5", accuracy: "0.45" }) });
    for (const found of [await locateTyped("Szczecin, Lipowa 999"), await locateQuery({ ...NONE, city: "Szczecin", street: "Lipowa", number: "999" })]) {
      expect(found.places).toEqual([]);
      expect(found.problem).toContain("nie ma");
      expect(found.area!.label).toBe("Szczecin, Lipowa");
      expect(found.area!.at[0]).toBeCloseTo(14.55, 1);
    }
    expect(await locateTyped("Szczecin, Lipna 5")).toMatchObject({ places: [], area: null });
  });
  test("by a number with a precinct, and several villages of one name are all offered", async () => {
    registers({ "Krzewica 134": `1\n${plot("060110_2.0008.134", "Krzewica", "Międzyrzec Podlaski")}`, "Nowa Wieś 12": `2\n${plot("026201_1.0031.12", "Nowa Wieś", "Legnica (miasto)")}\n${plot("040207_5.0013.12", "Nowa Wieś", "Jabłonowo Pomorskie")}`,
      "address=Legnica": address({ city: "Legnica", teryt: "026201" }), "326201_1.4119.16/9": `0\n${plot("326201_1.4119.16/9")}`, "026201_1.0031.7": `0\n${plot("026201_1.0031.7", "Nowa Wieś", "Legnica (miasto)")}`, "address=Szczecin": address({ city: "Szczecin" }) });
    expect((await locateTyped("Krzewica 134")).places.map((p) => p.id)).toEqual(["060110_2.0008.134"]);
    expect((await locateQuery({ ...NONE, precinct: "Nowa Wieś", plot: "12" })).places).toHaveLength(2);
    expect((await locateQuery({ ...NONE, city: "Legnica", precinct: "Nowa Wieś", plot: "12" })).places.map((p) => p.id)).toEqual(["026201_1.0031.12"]);
    expect((await locateQuery({ ...NONE, city: "Szczecin", precinct: "4119", plot: "16/9" })).places.map((p) => p.id)).toEqual(["326201_1.4119.16/9"]);
    expect((await locateQuery({ ...NONE, city: "Legnica", precinct: "31", plot: "7" })).places.map((p) => p.id)).toEqual(["026201_1.0031.7"]);
    expect((await locateQuery({ ...NONE, plot: "16/9" })).problem).toContain("Dopisz miejscowość");
  });
  test("a street without a town is asked about, but a village named like a street is found", async () => {
    registers({ "address=Krzewica 12": address({ city: "Krzewica", number: "12", jednostka: "{Polska,lubelskie,bialski,\"Międzyrzec Podlaski\"}" }), GetParcelByXY: `0\n${plot("060110_2.0008.86")}` });
    expect((await locateQuery({ ...NONE, street: "Krzewica", number: "12" })).places[0]!.label).toBe("Krzewica 12 (gmina Międzyrzec Podlaski)");
    expect((await locateQuery({ ...NONE, street: "Lipowa", number: "5" })).problem).toBe("W jakiej miejscowości jest Lipowa 5?");
  });
  test("an id or a point needs no understanding, and a point without a plot stays on the map", async () => {
    const asked = registers({ "326201_1.4119.16/9": `0\n${plot("326201_1.4119.16/9")}` });
    expect((await locateExact("Pokaż 326201_1.4119.16/9"))!.places[0]!.id).toBe("326201_1.4119.16/9");
    expect(await locateExact("54.70, 18.600")).toBeNull();
    expect((await locateExact("54.700, 18.600"))!.area).toMatchObject({ at: [18.6, 54.7] });
    expect(asked.every((a) => a.startsWith("https://uldk.gugik.gov.pl/"))).toBe(true);
    expect(await locateExact("Lipowa 5")).toBeNull();
  });
});

test("each part of the country is measured in its own zone", () => {
  expect([14.5, 16.9, 20, 23.2].map(surveyCrs)).toEqual(["EPSG:2176", "EPSG:2177", "EPSG:2178", "EPSG:2179"]);
});

test("a plot with a street along it is a road, and one that the street only touches is not", () => {
  const box = (x: number, y: number, w: number, h: number): Polygon => [[[x, y], [x + w, y], [x + w, y + h], [x, y + h]]];
  const street: Point[] = [[-50, 5], [150, 5]];
  expect(carriesStreet(box(0, 0, 100, 10), [street])).toBe(true);
  expect(carriesStreet(box(0, 10, 100, 40), [street])).toBe(false);
  expect(carriesStreet(box(148, 0, 40, 40), [street])).toBe(false);
});

test("what no service gives is said, and what the user adds is used", async () => {
  const saved = (await Bun.file("fixtures/parcels/326201_1.4119.16-9.json").json()) as ParcelSources;
  const sources: ParcelSources = { ...saved, id: "306401_1.0051.12", landUse: [], zones: [], buildingLines: [], unavailable: ["zones", "buildingLines", "landUse"] };
  const card = buildCard(sources, false);
  expect(card.gaps.map((g) => g.id)).toEqual(expect.arrayContaining(["no-zone", "roads-not-listed"]));
  expect(card.gaps.some((g) => g.id.startsWith("failure"))).toBe(false);
  expect(card.edges.some((e) => e.road)).toBe(false);
  const [a, b] = card.edges[2]!.segment;
  const known = withUser(card, { zoneSymbol: " 3MN/U ", assumptions: { access: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] } });
  expect(known.edges.flatMap((e, i) => (e.road ? [i] : []))).toEqual([2]);
  expect(known.localPlan).toMatchObject({ zone: "3MN/U", zoneByUser: true });
  expect([zoneAllows(known, ["MN"]), zoneAllows(known, ["ZP"])]).toEqual([true, false]);
  const cleared = withUser(known, { zoneSymbol: "", assumptions: { access: null } });
  expect([cleared.edges.some((e) => e.road), cleared.localPlan!.zone]).toEqual([false, ""]);
  expect(buildCard({ ...sources, localPlans: [], unavailable: ["localPlans"] }, false).gaps.map((g) => g.id)).toContain("plans-not-listed");
  const knownNarrow = buildCard({ ...saved, zones: [{ plan: "0770", symbol: "3MNW", description: "", polygon: saved.polygon }] }, true);
  expect(knownNarrow.localPlan!.zone).toBe("3MNW");
  expect(withUser(knownNarrow, { zoneSymbol: "ZP", assumptions: { access: null } }).localPlan!.zone).toBe(knownNarrow.localPlan!.zone);
});

test("a resolution is read only from a public address", async () => {
  registers({});
  for (const url of ["http://bip.example.pl/a.pdf", "https://127.0.0.1/a.pdf", "https://localhost/a.pdf", "https://192.168.0.1/a.pdf", "https://[::1]/a.pdf", "https://router.local/a.pdf", "https://bip.gov.pl:8443/a.pdf", "https://a:b@bip.gov.pl/a.pdf"]) expect(readResolution(url)).rejects.toThrow("adres uchwały");
});
