import { afterEach, expect, test } from "bun:test";
import sharp from "sharp";
import { project } from "../geo/projection";
import { photoFromTiles } from "./photoTiles";

const realFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = realFetch; });

const PIXEL = 236.23559151785716 * 0.00028;
const at = [205_000, 632_000] as const;
let asked = 0;

/** A map that is red west of the point and blue east of it, and dark south of it. */
const serve = (paint: (east: number, north: number) => [number, number, number]) => {
  asked = 0;
  globalThis.fetch = (async (input: unknown) => {
    asked++;
    const q = new URL(String(input)).searchParams;
    const pixel = PIXEL * 2 ** (16 - Number(q.get("TILEMATRIX")!.split(":").at(-1)));
    const [c, r] = [Number(q.get("TILECOL")), Number(q.get("TILEROW"))];
    const data = Buffer.alloc(512 * 512 * 3);
    for (let y = 0, o = 0; y < 512; y++) for (let x = 0; x < 512; x++) for (const v of paint(100_000 + (c * 512 + x + 0.5) * pixel, 850_000 - (r * 512 + y + 0.5) * pixel)) data[o++] = v;
    return new Response(new Uint8Array(await sharp(data, { raw: { width: 512, height: 512, channels: 3 } }).jpeg({ quality: 95, chromaSubsampling: "4:4:4" }).toBuffer()));
  }) as unknown as typeof fetch;
};
const box = (half: number) => {
  const [x, y] = project([at[0], at[1]], "EPSG:2180", "EPSG:2176");
  return { minX: x - half, minY: y - half, maxX: x + half, maxY: y + half };
};

test("tiles become one photo in the system of the plot, turned and placed exactly", async () => {
  serve((e, n) => [e < at[0] ? 220 : 20, 40, e < at[0] ? 20 : 220].map((v) => (n < at[1] ? v / 2 : v)) as [number, number, number]);
  const { data, info } = await sharp(await photoFromTiles("HighResolution", box(40), "EPSG:2176", 800)).raw().toBuffer({ resolveWithObject: true });
  expect([info.width, info.height]).toEqual([800, 800]);
  const colour = (x: number, y: number) => data[(y * 800 + x) * 3]!;
  expect(colour(385, 385)).toBeGreaterThan(180);
  expect(colour(415, 385)).toBeLessThan(60);
  expect(colour(385, 415)).toBeGreaterThan(80);
  expect(colour(385, 415)).toBeLessThan(140);
  expect(asked).toBeLessThanOrEqual(30);
});

test("a large plot takes coarser tiles, and white tiles are no photo", async () => {
  serve(() => [90, 120, 60]);
  await photoFromTiles("HighResolution", box(400), "EPSG:2176", 200);
  expect(asked).toBeLessThanOrEqual(30);
  serve(() => [255, 255, 255]);
  await expect(photoFromTiles("HighResolution", box(20), "EPSG:2176", 200)).rejects.toThrow("no photo");
});
