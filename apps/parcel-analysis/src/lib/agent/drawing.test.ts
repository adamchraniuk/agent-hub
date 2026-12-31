import { expect, test } from "bun:test";
import { writeArrayBuffer } from "geotiff";
import { buildCard, withUser } from "../card";
import type { Point, Polygon } from "../geo/polygon";
import { zoneAllows, zoneLetters } from "../rules/check";
import { isBlank } from "../sources/orthophoto";
import { cutDrawing } from "../sources/planDrawing";
import type { getPublic } from "../sources/publicHttp";
import { squareSources } from "@/testing/cards";
import type { ParcelSources, PlanReading } from "../types";
import { joinLines, namedIn, readDrawing } from "./drawing";
import type { ModelCall } from "./model";

const plot: Polygon = [[[10, 10], [30, 10], [30, 40], [10, 40]]];
const cut = { image: new Uint8Array(), box: { minX: 0, minY: 0, maxX: 40, maxY: 50 }, width: 400, height: 500 };
const answers = (value: unknown): ModelCall => async ({ schema }) => ({ value: schema.parse(value), usage: { input: 1, output: 1 } });

test("shares of zones stay within the plot", async () => {
  const read = async (shares: number[]) => (await readDrawing(answers({ zones: shares.map((share, i) => ({ symbol: `${i + 1}MN`, share })), lines: [] }), "p", plot, cut, cut, null)).reading.zones.map((z) => Math.round(z.share));
  expect(await read([400])).toEqual([100]);
  expect(await read([80, 80])).toEqual([50, 50]);
  expect(await read([60, 30])).toEqual([60, 30]);
});

test("a symbol counts only as the resolution writes it", () => {
  const pages = ["§ 7. Ustalenia dla terenu P.W.2204.UO/ZP", "teren elementarny P.W.2207.MN, MW, U oraz 14U"];
  expect(namedIn("P.W.2204.UO/ZP", pages)).toBe(true);
  expect(namedIn("P.W.2207.MN,MW,U", pages)).toBe(true);
  expect(namedIn("4U", pages)).toBe(false);
  expect(namedIn("P.W.2204.UO", ["P.W.2204.UOX"])).toBe(false);
  expect(namedIn("P.W.2205.U", pages)).toBe(false);
  expect(namedIn("", pages)).toBe(false);
  expect(namedIn("U", ["Dz. U. z 2023 r. poz. 977", "MN i U"])).toBe(false);
  expect(namedIn("U", ["tereny zabudowy usługowej, oznaczone symbolem U"])).toBe(true);
  expect(namedIn("1mn", ["teren 1MN"])).toBe(false);
  expect(namedIn("5W", ["§ 3 ust. 5 W przypadku podziału"])).toBe(false);
  expect(["teren 5 W", "oznaczone symbolem\n5W"].map((t) => namedIn("5W", [t]))).toEqual([true, true]);
  expect(["oznaczone symbolem\nMN", "MN – tereny zabudowy", "TERENY MN"].map((t) => namedIn("MN", [t]))).toEqual([true, true, true]);
});

test("the use comes after the number, not from the letters of the district", () => {
  expect(["D.U.3001.MN", "P.W.2207.MN,MW,U", "3MN", "1.8MN", "U", "4U", "3 MN / U", "3mn"].map(zoneLetters)).toEqual(["MN", "MN,MW,U", "MN", "MN", "U", "U", "MN/U", "MN"]);
});

test("pixels of the cut become points of the survey system, and a symbol that the resolution does not have is left out", async () => {
  const call = answers({ zones: [{ symbol: "5 MN", share: 80 }, { symbol: "6MN", share: 20 }], lines: [{ kind: "limit", points: [{ x: 90, y: 200 }, { x: 310, y: 200 }] }, { kind: "limit", points: [{ x: 0, y: 5 }, { x: 5, y: 5 }] }] });
  const { reading, rejected } = await readDrawing(call, "p1", plot, cut, cut, ["Teren 5MN"]);
  expect(reading.zones).toEqual([{ symbol: "5MN", share: 80 }]);
  expect(rejected).toEqual(["6MN"]);
  expect(reading.lines).toHaveLength(1);
  expect(reading.lines[0]!.points).toEqual([[5, 30], [35, 30]]);
  expect((await readDrawing(call, "p1", plot, cut, cut, null)).reading).toMatchObject({ inResolution: false, zones: [{ symbol: "5MN" }, { symbol: "6MN" }] });
});

test("two lines that meet are one line, whichever way each was read", () => {
  const corner: Point = [25, 35];
  for (const [a, b] of [[[[10, 35], corner], [corner, [25, 10]]], [[corner, [10, 35]], [[25, 10], [25.5, 34.5]]]] as Point[][][]) {
    const joined = joinLines([{ obligatory: false, points: a! }, { obligatory: false, points: b! }], plot);
    expect(joined).toHaveLength(1);
    expect(joined[0]!.points).toHaveLength(3);
  }
  expect(joinLines([{ obligatory: false, points: [[10, 35], corner] }, { obligatory: true, points: [corner, [25, 10]] }], plot)).toHaveLength(2);
});

const readSources = (): ParcelSources => ({ ...squareSources(), zones: [], buildingLines: [], unavailable: ["zones", "buildingLines"], localPlans: [{ id: "77APP", title: "Test", inForce: true, status: "", share: 1, documentUrl: "https://a.pl/x.pdf", drawings: [{ url: "https://a.pl/x.tif", crs: "EPSG:2179" }] }] });

test("the card takes the zone from the reading, says so, and lets the person correct it", () => {
  const reading: PlanReading = { plan: "77APP", zones: [{ symbol: "1KD.D", share: 60 }, { symbol: "5MN", share: 40 }], lines: [], inResolution: true };
  expect(buildCard(readSources(), true).localPlan).toMatchObject({ zone: "", drawing: true });
  const card = buildCard(readSources(), true, reading);
  expect(card.localPlan).toMatchObject({ zone: "5MN", zoneRead: "5MN" });
  expect(card.gaps.map((g) => g.id)).toContain("read-from-drawing");
  expect(card.gaps.map((g) => g.id)).not.toContain("no-zone");
  expect(zoneAllows(card, ["U"])).toBe(false);
  const corrected = withUser(card, { zoneSymbol: "7U", assumptions: { access: null } });
  expect(corrected.localPlan!.zone).toBe("7U");
  expect(withUser(corrected, { zoneSymbol: "", assumptions: { access: null } }).localPlan!.zone).toBe("5MN");
  expect(card.localPlan!.zoneShare).toBe(40);
  expect(card.gaps.map((g) => g.id)).toContain("mixed-zones");
  expect(buildCard(readSources(), true, { ...reading, drawing: "https://a.pl/older.tif" }).localPlan!.zone).toBe("");
  expect(buildCard(readSources(), true, { ...reading, plan: "other" }).localPlan!.zone).toBe("");
});

test("only the part of the drawing around the plot is downloaded, and it lies where it should", async () => {
  const [w, h] = [600, 600];
  const pixels = new Uint8Array(w * h * 3).fill(255);
  const file = new Uint8Array(writeArrayBuffer(pixels, { width: w, height: h, SamplesPerPixel: 3, BitsPerSample: [8, 8, 8], PhotometricInterpretation: 2, ModelPixelScale: [0.5, 0.5, 0], ModelTiepoint: [0, 0, 0, 8_500_000, 5_900_300, 0], ProjectedCSTypeGeoKey: 2179, GTModelTypeGeoKey: 1 } as never) as ArrayBuffer);
  const get: typeof getPublic = async (_, { headers }) => {
    const [, from, to] = /bytes=(\d+)-(\d+)/.exec(new Headers(headers).get("range") ?? "") ?? [];
    const body = file.slice(Number(from), Number(to) + 1);
    return { status: 206, body, headers: { "content-range": `bytes ${from}-${Number(from) + body.length - 1}/${file.length}`, "content-type": "image/tiff" } };
  };
  const at = (x: number, y: number): Polygon => [[[8_500_000 + x, 5_900_000 + y], [8_500_020 + x, 5_900_000 + y], [8_500_020 + x, 5_900_030 + y], [8_500_000 + x, 5_900_030 + y]]];
  const drawing = { url: "https://plany.example.pl/a.tif", crs: "EPSG:2179" as const };
  const cuts = await cutDrawing(drawing, at(100, 100), "EPSG:2179", [{ margin: 25, outlined: false }], get);
  const { box, width, height } = cuts![0]!;
  expect([box.minX - 8_500_075, box.maxX - 8_500_145, box.minY - 5_900_075, box.maxY - 5_900_155].every((d) => Math.abs(d) <= 0.5)).toBe(true);
  expect([width / (box.maxX - box.minX), height / (box.maxY - box.minY)]).toEqual([2, 2]);
  expect([...cuts![0]!.image.slice(1, 4)]).toEqual([80, 78, 71]);
  expect(await cutDrawing(drawing, at(290, 100), "EPSG:2179", [{ margin: 25, outlined: true }], get)).toBeNull();
  expect(cutDrawing({ ...drawing, url: "https://127.0.0.1/a.tif" }, at(0, 0), "EPSG:2179", [])).rejects.toThrow();
});

test("twenty plots at once ask a server for two drawings at a time, with few requests, and all get theirs", async () => {
  const [w, h] = [600, 600];
  const file = new Uint8Array(writeArrayBuffer(new Uint8Array(w * h).fill(200), { width: w, height: h, SamplesPerPixel: 1, BitsPerSample: [8], PhotometricInterpretation: 1, ModelPixelScale: [0.5, 0.5, 0], ModelTiepoint: [0, 0, 0, 8_500_000, 5_900_300, 0], ProjectedCSTypeGeoKey: 2179, GTModelTypeGeoKey: 1 } as never) as ArrayBuffer);
  const open = new Set<string>();
  let [requests, most] = [0, 0];
  const at: Polygon = [[[8_500_100, 5_900_100], [8_500_120, 5_900_100], [8_500_120, 5_900_130], [8_500_100, 5_900_130]]];
  const one = async (i: number) => {
    const url = `https://plany.example.pl/${i}.tif`;
    const get: typeof getPublic = async (_, { headers }) => {
      requests++;
      open.add(url);
      most = Math.max(most, open.size);
      await Bun.sleep(3);
      const [, from, to] = /bytes=(\d+)-(\d+)/.exec(new Headers(headers).get("range") ?? "") ?? [];
      const body = file.slice(Number(from), Number(to) + 1);
      return { status: 206, body, headers: { "content-range": `bytes ${from}-${Number(from) + body.length - 1}/${file.length}`, "content-type": "image/tiff" } };
    };
    const cuts = await cutDrawing({ url, crs: "EPSG:2179" }, at, "EPSG:2179", [{ margin: 25, outlined: false }], get);
    open.delete(url);
    return cuts;
  };
  const all = await Promise.all(Array.from({ length: 20 }, (_, i) => one(i)));
  expect(all.every((cuts) => cuts?.length === 1)).toBe(true);
  expect(most).toBeLessThanOrEqual(3);
  expect(requests / 20).toBeLessThan(20);
});

test("a white picture from the photo service is not a photo", () => {
  const jpeg = (size: number) => Object.assign(new Uint8Array(size), [0xff, 0xd8, 0xff, 0xc0, 0, 17, 8, 1, 0, 1, 0]);
  expect(isBlank(jpeg(2000))).toBe(true);
  expect(isBlank(jpeg(9000))).toBe(false);
});

test("a drawing that is one tile too large for the memory is refused before it is downloaded", async () => {
  const [w, h] = [6000, 6000];
  const sheet = (width: number, height: number, scale: number) => ({ width, height, SamplesPerPixel: 1, BitsPerSample: [8], PhotometricInterpretation: 1, ModelPixelScale: [scale, scale, 0], ModelTiepoint: [0, 0, 0, 8_500_000, 5_900_600, 0], ProjectedCSTypeGeoKey: 2179, GTModelTypeGeoKey: 1 }) as never;
  const file = new Uint8Array(writeArrayBuffer(new Uint8Array(w * h).fill(200), sheet(w, h, 0.1)) as ArrayBuffer);
  let bytes = 0;
  const get: typeof getPublic = async (_, { headers }) => {
    const [, from, to] = /bytes=(\d+)-(\d+)/.exec(new Headers(headers).get("range") ?? "") ?? [];
    const body = file.slice(Number(from), Number(to) + 1);
    bytes += body.length;
    return { status: 206, body, headers: { "content-range": `bytes ${from}-${Number(from) + body.length - 1}/${file.length}`, "content-type": "image/tiff" } };
  };
  const large: Polygon = [[[8_500_030, 5_900_030], [8_500_570, 5_900_030], [8_500_570, 5_900_570], [8_500_030, 5_900_570]]];
  await expect(cutDrawing({ url: "https://plany.example.pl/a.tif", crs: "EPSG:2179" }, large, "EPSG:2179", [{ margin: 25, outlined: false }], get)).rejects.toThrow(/nietypowy|unusual/);
  expect(bytes).toBeLessThan(1_000_000);
});

test("the person can leave out the lines that the model read, and take them back", () => {
  const p = squareSources().polygon[0]!;
  const [x, y] = [Math.min(...p.map((q) => q[0])), Math.min(...p.map((q) => q[1]))];
  const reading: PlanReading = { plan: "77APP", zones: [{ symbol: "5MN", share: 100 }], lines: [{ obligatory: false, points: [[x - 5, y + 6], [x + 5, y + 6]] }], inResolution: true };
  const none = { assumptions: { access: null } };
  const card = withUser(buildCard(readSources(), true, reading), none);
  expect([card.buildingLines.length, card.openLine]).toEqual([1, true]);
  const without = withUser(card, { ...none, withoutReadLines: true });
  expect([without.buildingLines.length, without.openLine, without.gaps.some((g) => g.id === "open-line")]).toEqual([0, false, false]);
  const back = withUser(without, none);
  expect([back.buildingLines.length, back.openLine, back.gaps.some((g) => g.id === "open-line")]).toEqual([1, true, true]);
});
