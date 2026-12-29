import sharp from "sharp";
import type { bounds } from "../geo/polygon";
import { project, type SurveyCrs } from "../geo/projection";
import { fetchBytes, withQuery } from "./http";

const WMTS = "https://mapy.geoportal.gov.pl/wss/service/PZGIK/ORTO/WMTS/";
/** Tiles in EPSG:2180, counted from the north-west corner. Level 16 has the finest pixels. */
const [WEST, NORTH, SIDE, FINEST, FINEST_LEVEL] = [100_000, 850_000, 512, 236.23559151785716 * 0.00028, 16];
const MOST_TILES = 30;
const AT_ONCE = 6;
const TIMEOUT_MS = 12_000;
/** Part of nearly white pixels in a picture that is missing. Snow and roofs in a real photo stay far below. */
const WHITE = 0.2;

type Box = ReturnType<typeof bounds>;

async function tile(service: string, level: number, column: number, row: number): Promise<Buffer> {
  const file = await fetchBytes(withQuery(WMTS + service, {
    SERVICE: "WMTS", REQUEST: "GetTile", VERSION: "1.0.0", LAYER: "ORTOFOTOMAPA", STYLE: "default", FORMAT: "image/jpeg", TILEMATRIXSET: "EPSG:2180", TILEMATRIX: `EPSG:2180:${level}`, TILEROW: row, TILECOL: column,
  }), 2, TIMEOUT_MS);
  const { data, info } = await sharp(file, { limitInputPixels: SIDE * SIDE }).toColourspace("srgb").removeAlpha().raw().toBuffer({ resolveWithObject: true });
  if (info.width !== SIDE || info.height !== SIDE || info.channels !== 3) throw new Error("a tile of another size");
  return data;
}

/** The photo of a box in the system of the plot, put together from the map tiles. They answer in about a second, the picture service in fifteen. */
export async function photoFromTiles(service: "HighResolution" | "StandardResolution", box: Box, crs: SurveyCrs, longer: number): Promise<Uint8Array> {
  const [w, h] = [box.maxX - box.minX, box.maxY - box.minY];
  const scale = longer / Math.max(w, h);
  const [width, height] = [Math.round(w * scale), Math.round(h * scale)];
  const corner = project([box.minX, box.maxY], crs, "EPSG:2180");
  const right = project([box.maxX, box.maxY], crs, "EPSG:2180");
  const below = project([box.minX, box.minY], crs, "EPSG:2180");
  const last = [right[0] + below[0] - corner[0], right[1] + below[1] - corner[1]] as const;
  const easts = [corner[0], right[0], below[0], last[0]];
  const norths = [corner[1], right[1], below[1], last[1]];
  for (let level = FINEST_LEVEL; ; level--) {
    const pixel = FINEST * 2 ** (FINEST_LEVEL - level);
    const size = pixel * SIDE;
    const [c0, c1] = [Math.floor((Math.min(...easts) - WEST) / size), Math.floor((Math.max(...easts) - WEST) / size)];
    const [r0, r1] = [Math.floor((NORTH - Math.max(...norths)) / size), Math.floor((NORTH - Math.min(...norths)) / size)];
    const [across, down] = [c1 - c0 + 1, r1 - r0 + 1];
    if (across * down > MOST_TILES) continue;
    const wanted = Array.from({ length: across * down }, (_, i) => i);
    const tiles: Buffer[] = [];
    await Promise.all(Array.from({ length: AT_ONCE }, async () => {
      for (let i = wanted.shift(); i !== undefined; i = wanted.shift()) tiles[i] = await tile(service, level, c0 + (i % across), r0 + Math.floor(i / across));
    }));
    const out = Buffer.alloc(width * height * 3);
    const [x0, y0] = [(corner[0] - WEST) / pixel - c0 * SIDE - 0.5, (NORTH - corner[1]) / pixel - r0 * SIDE - 0.5];
    const [ux, uy] = [(right[0] - corner[0]) / pixel / width, (corner[1] - right[1]) / pixel / width];
    const [vx, vy] = [(below[0] - corner[0]) / pixel / height, (corner[1] - below[1]) / pixel / height];
    const [lastX, lastY] = [across * SIDE - 1, down * SIDE - 1];
    const at = (x: number, y: number, k: number) => tiles[Math.floor(y / SIDE) * across + Math.floor(x / SIDE)]![((y % SIDE) * SIDE + (x % SIDE)) * 3 + k]!;
    let white = 0;
    for (let j = 0, o = 0; j < height; j++)
      for (let i = 0; i < width; i++) {
        const x = Math.min(lastX, Math.max(0, x0 + (i + 0.5) * ux + (j + 0.5) * vx));
        const y = Math.min(lastY, Math.max(0, y0 + (i + 0.5) * uy + (j + 0.5) * vy));
        const [xi, yi] = [Math.min(lastX - 1, Math.floor(x)), Math.min(lastY - 1, Math.floor(y))];
        const [fx, fy] = [x - xi, y - yi];
        let least = 255;
        for (let k = 0; k < 3; k++) {
          const v = (at(xi, yi, k) * (1 - fx) + at(xi + 1, yi, k) * fx) * (1 - fy) + (at(xi, yi + 1, k) * (1 - fx) + at(xi + 1, yi + 1, k) * fx) * fy;
          out[o++] = v;
          if (v < least) least = v;
        }
        if (least > 250) white++;
      }
    if (white > WHITE * width * height) throw new Error("no photo here in this service");
    return new Uint8Array(await sharp(out, { raw: { width, height, channels: 3 } }).jpeg({ quality: 88 }).toBuffer());
  }
}
