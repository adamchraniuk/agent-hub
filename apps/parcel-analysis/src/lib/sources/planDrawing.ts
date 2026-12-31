import { crc32, deflateSync } from "node:zlib";
import { say } from "language";
import { BaseClient, BaseResponse, fromCustomClient, type GeoTIFFImage } from "geotiff";
import { bounds, type Point, type Polygon, segments } from "../geo/polygon";
import { projectPolygon, type SurveyCrs } from "../geo/projection";
import { line } from "./line";
import { getPublic, isPublic, NotPublic, type PublicAnswer } from "./publicHttp";
import { BadDrawing, checkTiles, limitReads, MAX_READ, readInGroups } from "./tiffLimits";

/** The official drawing of a local plan: a GeoTIFF that the municipality has to enter in the national register. */
export interface PlanDrawing {
  url: string;
  crs: SurveyCrs;
}
/** A cut from the drawing. `box` says where it lies, in the system of the plot. */
export interface DrawingCut {
  image: Uint8Array;
  box: { minX: number; minY: number; maxX: number; maxY: number };
  width: number;
  height: number;
}

/** One cut lies under the editor, the other two go to the model that reads the drawing. */
export const VIEWS = { layer: { margin: 25, outlined: false }, near: { margin: 25, outlined: true }, wide: { margin: 120, outlined: true } };
const MAX_SIDE = 1400;
const TIMEOUT_MS = 60_000;
/** One part of a drawing. Whole drawings are never read. */
const MAX_PART = 40_000_000;
/** For one cut. Most drawings need up to 20 requests and a few megabytes, but one that is not packed can need 200 MB. */
const MAX_REQUESTS = 500;
const MAX_BYTES = 200_000_000;
/** Parts of a pixel that come only from counting with large coordinates. */
const NOISE = 1e-3;
/** Source pixels that are taken into memory at once. A larger cut is read in blocks. */
const MAX_PIXELS = 16_000_000;
const BLOCK_PIXELS = 4_000_000;

/** Smaller copies of the drawing in one file. A file can list its images in a circle. */
const MAX_SIZES = 20;

class Part extends BaseResponse {
  constructor(private readonly answer: PublicAnswer) { super(); }
  override get status() { return this.answer.status; }
  override getHeader(name: string) { return this.answer.headers[name.toLowerCase()]; }
  override async getData() { return this.answer.body.slice().buffer as ArrayBuffer; }
}
export class PublicClient extends BaseClient {
  private asked = 0;
  private bytes = 0;
  private whole: Uint8Array | null = null;
  private length = Infinity;
  constructor(url: string, private readonly get: typeof getPublic, private readonly signal: AbortSignal) { super(url); }
  /** The library passes no signal when it reads what the file says about itself, so the one of the whole cut is used. */
  override async request({ headers }: RequestInit = {}) {
    this.signal.throwIfAborted();
    const [from, last] = (/bytes=(\d+)-(\d+)/.exec(new Headers(headers).get("range") ?? "") ?? []).slice(1).map(Number) as [number, number];
    // Some servers refuse a part that goes past the end of the file.
    const to = Math.min(last, this.length - 1);
    if (this.whole && from >= this.whole.length) throw new BadDrawing("range");
    if (this.whole) return this.part(this.whole, from, to);
    if (from > to) return new Part({ status: 416, body: new Uint8Array(), headers: {} });
    const range = { range: `bytes=${from}-${to}` };
    const once = async () => {
      if (++this.asked > MAX_REQUESTS || this.bytes > MAX_BYTES) throw new BadDrawing("size");
      let seen = 0;
      const answer = await this.get(this.url, { headers: range, maxBytes: MAX_PART, signal: this.signal, onBytes: (count) => { seen += count; this.bytes += count; } });
      this.bytes += answer.body.length - seen;
      return answer;
    };
    const answer = await once().catch(async (error: unknown) => {
      if (error instanceof NotPublic || error instanceof BadDrawing) throw error;
      await new Promise((next) => setTimeout(next, 400));
      this.signal.throwIfAborted();
      return once();
    });
    if (answer.status !== 200 && answer.status !== 206) return new Part(answer);
    const { body } = answer;
    const said = answer.headers["content-range"];
    const [start, end, total] = (/^bytes (\d+)-(\d+)\/(\d+|\*)$/.exec(said ?? "") ?? []).slice(1).map(Number) as [number, number, number];
    const asked = to - from + 1;
    // Some servers send the whole file each time, and a few of them say that it is the part.
    if (answer.status === 200 || (said ? start === 0 && end === total - 1 && body.length === total : body.length > asked || (from === 0 && body.length < asked))) {
      if (!/^(?:II[*+]\0|MM\0[*+])/.test(Buffer.from(body.subarray(0, 4)).toString("latin1"))) throw new BadDrawing("range");
      if (from >= body.length) throw new BadDrawing("range");
      this.whole = body;
      return this.part(body, from, to);
    }
    if (said && (start !== from || body.length !== end - start + 1 || end > to || (end < to && total > 0 && end !== total - 1))) throw new BadDrawing("range");
    if (total) this.length = total;
    else if (body.length < asked) this.length = from + body.length;
    return this.part(body, 0, body.length, from, total || Infinity);
  }
  private part(file: Uint8Array, from: number, to: number, start = from, total = file.length) {
    const body = file.subarray(from, to + 1);
    return new Part({ status: 206, body, headers: { "content-type": "image/tiff", "content-range": `bytes ${start}-${start + body.length - 1}/${total === Infinity ? "*" : total}` } });
  }
}
const OUTLINE = [255, 0, 255] as const;

export function encodePng(rgb: Uint8Array, width: number, height: number): Uint8Array {
  const rows = Buffer.alloc((width * 3 + 1) * height);
  for (let y = 0; y < height; y++) Buffer.from(rgb.buffer, rgb.byteOffset + y * width * 3, width * 3).copy(rows, y * (width * 3 + 1) + 1);
  const chunk = (type: string, data: Uint8Array) => {
    const body = Buffer.concat([Buffer.from(type, "latin1"), data]);
    const out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length, 0);
    body.copy(out, 4);
    out.writeUInt32BE(crc32(body), body.length + 4);
    return out;
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(width, 0);
  head.writeUInt32BE(height, 4);
  head.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", head), chunk("IDAT", deflateSync(rows)), chunk("IEND", Buffer.alloc(0))]);
}

function drawLine(rgb: Uint8Array, width: number, height: number, [ax, ay]: Point, [bx, by]: Point) {
  const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay)));
  for (let i = 0; i <= n; i++) {
    const [x, y] = [Math.round(ax + ((bx - ax) * i) / n), Math.round(ay + ((by - ay) * i) / n)];
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++)
      if (x + dx >= 0 && x + dx < width && y + dy >= 0 && y + dy < height) rgb.set(OUTLINE, ((y + dy) * width + x + dx) * 3);
  }
}

/** Tiles of a drawing are small, so they are asked for together: about 15 requests for a plot instead of 250. */
const BLOCKS = { blockSize: 65_536, cacheSize: 600 };
/** Whole cuts wait here, so that the time limit counts only the work. */
const inLine = line(2, 4, 40);

/** Reads only the parts of the drawing around the plot, because whole drawings take up to several hundred megabytes. Null when the plot is not on this sheet. */
export async function cutDrawing(drawing: PlanDrawing, plot: Polygon, plotCrs: SurveyCrs, views: { margin: number; outlined: boolean }[], get = getPublic, timeout = TIMEOUT_MS): Promise<DrawingCut[] | null> {
  if (!isPublic(new URL(drawing.url))) throw new Error(say("adres rysunku planu nie prowadzi do publicznej strony", "the address of the plan's drawing does not lead to a public page"));
  return inLine(new URL(drawing.url).hostname, async () => {
    const limit = new AbortController();
    const timer = setTimeout(() => limit.abort(new Error(say("rysunek planu nie wczytał się na czas", "the drawing of the plan did not load in time"))), timeout);
    try {
      return await Promise.race([
        cut(drawing, plot, plotCrs, views, get, limit.signal),
        new Promise<never>((_, fail) => limit.signal.addEventListener("abort", () => fail(limit.signal.reason), { once: true })),
      ]);
    } finally {
      clearTimeout(timer);
      limit.abort();
    }
  });
}

/** Reads a window too large for the memory block by block and gives it made smaller. Each pixel is the mean of all that fall on it, so thin lines of a detailed drawing stay. */
async function readSmaller(source: GeoTIFFImage, [left, top, right, bottom]: [number, number, number, number], width: number, height: number, signal: AbortSignal): Promise<Uint8Array> {
  const [tileWidth, tileHeight] = [source.getTileWidth(), source.getTileHeight()];
  // Blocks end where tiles end, so that no tile is unpacked twice.
  const across = tileWidth * Math.max(1, Math.min(Math.floor(Math.sqrt(BLOCK_PIXELS) / tileWidth), Math.floor(BLOCK_PIXELS / (tileWidth * tileHeight))));
  const down = tileHeight * Math.max(1, Math.floor(BLOCK_PIXELS / (across * tileHeight)));
  const sums = new Float64Array(width * height * 3);
  const counts = new Uint32Array(width * height);
  const columns = Uint32Array.from({ length: right - left }, (_, x) => Math.floor(((x + 0.5) * width) / (right - left)));
  for (let blockTop = Math.floor(top / down) * down; blockTop < bottom; blockTop += down) for (let blockLeft = Math.floor(left / across) * across; blockLeft < right; blockLeft += across) {
    const [x0, y0, x1, y1] = [Math.max(left, blockLeft), Math.max(top, blockTop), Math.min(right, blockLeft + across), Math.min(bottom, blockTop + down)];
    const block = (await source.readRGB({ window: [x0, y0, x1, y1], interleave: true, signal })) as unknown as ArrayLike<number>;
    let from = 0;
    for (let y = y0; y < y1; y++) {
      const row = Math.floor(((y - top + 0.5) * height) / (bottom - top)) * width;
      for (let x = x0; x < x1; x++, from += 3) {
        const to = row + columns[x - left]!;
        counts[to]!++;
        sums[to * 3]! += block[from]!;
        sums[to * 3 + 1]! += block[from + 1]!;
        sums[to * 3 + 2]! += block[from + 2]!;
      }
    }
  }
  return Uint8Array.from(sums, (sum, i) => Math.round(sum / counts[Math.floor(i / 3)]!));
}

async function cut(drawing: PlanDrawing, plot: Polygon, plotCrs: SurveyCrs, views: { margin: number; outlined: boolean }[], get: typeof getPublic, signal: AbortSignal): Promise<DrawingCut[] | null> {
  const file = await fromCustomClient(new PublicClient(drawing.url, get, signal), { allowFullFile: false, ...BLOCKS }, signal);
  limitReads(file);
  const image = await file.getImage();
  const own = projectPolygon(plot, plotCrs, drawing.crs);
  const [left, bottom, right, top] = image.getBoundingBox() as [number, number, number, number];
  const [w, h] = [image.getWidth(), image.getHeight()];
  const [perX, perY] = [w / (right - left), h / (top - bottom)];
  const b = bounds(own[0]!);
  if (!(w > 0 && h > 0 && b.minX >= left && b.maxX <= right && b.minY >= bottom && b.maxY <= top)) return null;
  const places = views.map(({ margin }) => {
    const window = [
      Math.max(0, Math.floor((b.minX - margin - left) * perX + NOISE)), Math.max(0, Math.floor((top - b.maxY - margin) * perY + NOISE)),
      Math.min(w, Math.ceil((b.maxX + margin - left) * perX - NOISE)), Math.min(h, Math.ceil((top - b.minY + margin) * perY - NOISE)),
    ] as [number, number, number, number];
    const [cw, ch] = [window[2] - window[0], window[3] - window[1]];
    const scale = Math.min(1, MAX_SIDE / Math.max(cw, ch));
    return { window, scale, width: Math.round(cw * scale), height: Math.round(ch * scale) };
  });
  const least = Math.min(...places.map((p) => p.scale));
  const sizes: GeoTIFFImage[] = [image];
  for (let i = 1; least <= 0.5 && i < MAX_SIZES; i++) {
    const smaller = await file.getImage(i).catch((error: unknown) => {
      // The end of the list, or a broken copy. The full drawing is still there.
      signal.throwIfAborted();
      if (error instanceof BadDrawing) throw error;
      return null;
    });
    if (!smaller) break;
    if (smaller.getSamplesPerPixel() !== image.getSamplesPerPixel() || Math.abs(smaller.getWidth() / smaller.getHeight() / (w / h) - 1) > 0.02) continue;
    if (smaller.getWidth() / w < least * 0.99) break;
    sizes.unshift(smaller);
  }
  const grouped = new Set<GeoTIFFImage>();
  const load = async ({ window, scale, width, height }: (typeof places)[number]) => {
    const source = sizes.find((s) => s.getWidth() / w >= scale * 0.99) ?? image;
    const [sw, sh] = [source.getWidth(), source.getHeight()];
    const part = [Math.floor((window[0] * sw) / w), Math.floor((window[1] * sh) / h), Math.min(sw, Math.ceil((window[2] * sw) / w)), Math.min(sh, Math.ceil((window[3] * sh) / h))] as [number, number, number, number];
    const pixels = (part[2] - part[0]) * (part[3] - part[1]);
    if (pixels * source.getSamplesPerPixel() > MAX_READ) throw new Error(say("rysunek planu jest zbyt szczegółowy, żeby odczytać z niego tak duży teren", "the drawing of the plan is too detailed to read such a large area from it"));
    const size = await checkTiles(source, part);
    if (!grouped.has(source)) readInGroups(file, source, size, signal);
    grouped.add(source);
    if (pixels > MAX_PIXELS) return readSmaller(source, part, width, height, signal);
    return Uint8Array.from((await source.readRGB({ window: part, width, height, resampleMethod: "bilinear", interleave: true, signal })) as unknown as ArrayLike<number>);
  };
  const read = new Map<number, Uint8Array>();
  for (const [i, { margin }] of views.entries()) if (!read.has(margin)) read.set(margin, await load(places[i]!));
  return views.map(({ margin, outlined }, i) => {
    const { window, scale, width, height } = places[i]!;
    const rgb = read.get(margin)!.slice();
    if (outlined) {
      const at = ([x, y]: Point): Point => [((x - left) * perX - window[0]) * scale, ((top - y) * perY - window[1]) * scale];
      for (const [a, z] of own.flatMap(segments)) drawLine(rgb, width, height, at(a), at(z));
    }
    const edge = { minX: left + window[0] / perX, maxX: left + window[2] / perX, maxY: top - window[1] / perY, minY: top - window[3] / perY };
    const box = drawing.crs === plotCrs ? edge : bounds(projectPolygon([[[edge.minX, edge.minY], [edge.maxX, edge.minY], [edge.maxX, edge.maxY], [edge.minX, edge.maxY]]], drawing.crs, plotCrs)[0]!);
    return { image: encodePng(rgb, width, height), box, width, height };
  });
}
