import { promisify } from "node:util";
import { inflate } from "node:zlib";
import { say } from "language";
import { addDecoder, BaseDecoder, type GeoTIFF, type GeoTIFFImage, type ImageFileDirectory } from "geotiff";
import sharp from "sharp";

const LZW = 5;
const PLAIN = 1;
const JPEG = 7;
const DEFLATE = [8, 32946];
const YCBCR = 6;
/** Unpacked bytes. Some towns have strips 22,000 pixels wide, so the size counts and not the side. */
const MAX_TILE = 16_000_000;
export const MAX_READ = 400_000_000;
const MAX_TILES = 10_000;
/** Unpacked bytes that are asked for together. All of them have to fit in the cache of the source at once. */
const MAX_GROUP = 16_000_000;
/** The most that a file may ask for at once. */
const MAX_SLICE = 24_000_000;
/** Real tables of a JPEG take under 2 kB. They are read again for each tile, so a file with millions of them would stop the server. */
const MAX_TABLES = 65_536;
const MAX_PARTS = 100;

export class BadDrawing extends Error {
  constructor(what: string) { super(say(`plik z rysunkiem planu jest nietypowy (${what})`, `the file with the plan's drawing is unusual (${what})`)); }
}

type SizeTag = "RowsPerStrip" | "ImageWidth" | "TileWidth" | "ImageLength" | "TileLength" | "PlanarConfiguration" | "Predictor";
type Parameters = ConstructorParameters<typeof BaseDecoder>[0];
function sizeOf({ tileWidth, tileHeight, bitsPerSample, planarConfiguration }: Parameters): number {
  const size = tileWidth * tileHeight * (typeof bitsPerSample === "number" || planarConfiguration === 2 ? 1 : bitsPerSample.length);
  if (!(size <= MAX_TILE)) throw new BadDrawing("tile");
  return size;
}
/** A strip may say that it has more rows than the image. The largest number there is is the default of the format. */
async function parametersOf(file: ImageFileDirectory): Promise<Parameters> {
  const number = async (tag: SizeTag) => Number(await file.loadValue(tag) ?? NaN);
  const strips = file.hasTag("StripOffsets");
  const rows = strips ? await number("RowsPerStrip") : 0;
  return {
    tileWidth: await number(strips ? "ImageWidth" : "TileWidth"),
    tileHeight: strips ? Math.min(rows || Infinity, await number("ImageLength")) : await number("TileLength"),
    bitsPerSample: Array.from(await file.loadValue("BitsPerSample") as ArrayLike<number>),
    planarConfiguration: await number("PlanarConfiguration") || 1,
    predictor: await number("Predictor") || 1,
  };
}

/** Unpacks LZW as TIFF writes it, into at most `size` bytes. Each string of the table is a place in what is already unpacked, so no input can make it loop. */
export function unpackLzw(data: Uint8Array, size: number): Uint8Array {
  const out = new Uint8Array(size);
  const starts = new Uint32Array(4096);
  const lengths = new Uint32Array(4096);
  let [next, bits, at, written, before, last] = [258, 9, 0, 0, 0, 0];
  while (at + bits <= data.length * 8 && written < size) {
    const byte = at >> 3;
    const code = (((data[byte]! << 16) | ((data[byte + 1] ?? 0) << 8) | (data[byte + 2] ?? 0)) >> (24 - bits - (at & 7))) & ((1 << bits) - 1);
    at += bits;
    if (code === 257) break;
    if (code === 256) {
      [next, bits, before] = [258, 9, 0];
      continue;
    }
    if (code > 257 && (!before || code > next || (code === next && next > 4095))) throw new BadDrawing("LZW");
    if (before && next < 4096) {
      starts[next] = last;
      lengths[next] = before + 1;
      next++;
    }
    const start = written;
    if (code < 256) out[written++] = code;
    else for (let i = 0; i < lengths[code]! && written < size; i++) out[written++] = out[starts[code]! + i]!;
    before = code < 256 ? 1 : lengths[code]!;
    last = start;
    if (next >= (1 << bits) - 1 && bits < 12) bits++;
  }
  return out;
}

/** The parts of a JPEG up to its first scan. The bytes from the scan on are left as they are. */
function partsOf(jpeg: Uint8Array): { parts: { kind: number; bytes: Uint8Array }[]; scan: Uint8Array } {
  const parts: { kind: number; bytes: Uint8Array }[] = [];
  if (jpeg[0] !== 0xff || jpeg[1] !== 0xd8) throw new BadDrawing("JPEG");
  for (let at = 2; at < jpeg.length;) {
    if (jpeg[at] !== 0xff) throw new BadDrawing("JPEG");
    const kind = jpeg[at + 1]!;
    if (kind === 0xff) { at++; continue; }
    if (kind === 0xda) return { parts, scan: jpeg.subarray(at) };
    if (kind === 0xd9) break;
    const length = (jpeg[at + 2]! << 8) | jpeg[at + 3]!;
    if (!(length >= 2 && at + 2 + length <= jpeg.length)) throw new BadDrawing("JPEG");
    if (parts.length >= MAX_PARTS) throw new BadDrawing("JPEG");
    parts.push({ kind, bytes: jpeg.subarray(at, at + 2 + length) });
    at += 2 + length;
  }
  return { parts, scan: new Uint8Array() };
}
const TABLES = [0xdb, 0xc4, 0xdd];
/** Says "these are not converted colours", so that the numbers come out as they are stored. What they mean is written in the TIFF, and the library turns them into colours. */
const AS_STORED = Uint8Array.of(0xff, 0xee, 0, 14, 0x41, 0x64, 0x6f, 0x62, 0x65, 0, 100, 0, 0, 0, 0, 0);

/** Unpacks one JPEG tile. The tables that all tiles share lie apart in the TIFF. */
export async function unpackJpeg(tile: Uint8Array, shared: Uint8Array | undefined, width: number, height: number, samples: number): Promise<Uint8Array> {
  const { parts, scan } = partsOf(tile);
  const frames = parts.filter(({ kind }) => !TABLES.includes(kind) && kind < 0xe0);
  const frame = frames[0]?.bytes;
  // A progressive JPEG of a few kilobytes can keep the server busy for minutes, and TIFF does not use them.
  if (!frame || frames.length !== 1 || ![0xc0, 0xc1].includes(frames[0]!.kind) || frame.length < 10 || !scan.length) throw new BadDrawing("JPEG");
  const [rows, columns] = [(frame[5]! << 8) | frame[6]!, (frame[7]! << 8) | frame[8]!];
  if (frame[4] !== 8 || columns !== width || !(rows >= 1 && rows <= height) || frame[9] !== samples || ![1, 3, 4].includes(samples)) throw new BadDrawing("JPEG");
  const tables = shared?.length ? partsOf(shared).parts.filter(({ kind }) => TABLES.includes(kind)) : [];
  const whole = Buffer.concat([tile.subarray(0, 2), ...(samples === 4 ? [] : [AS_STORED]), ...tables.map((p) => p.bytes), ...parts.filter(({ kind }) => kind < 0xe0).map((p) => p.bytes), scan]);
  const image = sharp(whole, { limitInputPixels: width * height });
  const colours = samples === 4 ? image.pipelineColourspace("cmyk").toColourspace("cmyk") : image.toColourspace(samples === 1 ? "b-w" : "srgb");
  const { data, info } = await colours.raw().toBuffer({ resolveWithObject: true })
    .catch(() => { throw new BadDrawing("JPEG"); });
  if (info.width !== width || info.height !== rows || info.channels !== samples) throw new BadDrawing("JPEG");
  const out = new Uint8Array(width * height * samples);
  out.set(data);
  // Four channels can only be read as ink, which comes out turned over: 255 for none.
  if (samples === 4) for (let i = 0; i < data.length; i++) out[i] = 255 - out[i]!;
  return out;
}

const unzip = promisify(inflate);
let queue: Promise<unknown> = Promise.resolve();
/** One tile at a time, with a pause after each, so that other people's requests are served in between. */
const inTurn = <T>(work: () => T | Promise<T>): Promise<T> => {
  const mine = queue.then(() => new Promise((next) => setImmediate(next))).then(work);
  queue = mine.catch(() => {});
  return mine;
};

class Plain extends BaseDecoder {
  override decodeBlock(buffer: ArrayBufferLike) { return buffer; }
}
class Lzw extends BaseDecoder {
  override decodeBlock(buffer: ArrayBufferLike) { return inTurn(() => unpackLzw(new Uint8Array(buffer), sizeOf(this.parameters)).buffer); }
}
class Deflate extends BaseDecoder {
  override decodeBlock(buffer: ArrayBufferLike) {
    return inTurn(async () => {
      const most = sizeOf(this.parameters) + 1024;
      const out = await unzip(new Uint8Array(buffer), { maxOutputLength: most, chunkSize: most });
      // Node leaves old memory of the server after the unpacked bytes, and a short tile would show it in the picture.
      if (out.byteOffset === 0 && out.buffer.byteLength === most) {
        new Uint8Array(out.buffer).fill(0, out.byteLength);
        return out.buffer;
      }
      const whole = new Uint8Array(most);
      whole.set(out);
      return whole.buffer;
    });
  }
}
class Jpeg extends BaseDecoder {
  override decodeBlock(buffer: ArrayBufferLike) {
    const { tileWidth, tileHeight, jpegTables } = this.parameters as Parameters & { jpegTables?: Uint8Array };
    return inTurn(async () => (await unpackJpeg(new Uint8Array(buffer), jpegTables, tileWidth, tileHeight, sizeOf(this.parameters) / (tileWidth * tileHeight))).buffer);
  }
}
addDecoder(PLAIN, async () => Plain, parametersOf);
addDecoder(LZW, async () => Lzw, parametersOf);
addDecoder(DEFLATE, async () => Deflate, parametersOf);
addDecoder(JPEG, async () => Jpeg, async (file) => {
  const tables = await file.loadValue("JPEGTables") as ArrayLike<number> | undefined;
  if (tables && !(tables.length <= MAX_TABLES)) throw new BadDrawing("JPEG");
  return { ...await parametersOf(file), jpegTables: tables && Uint8Array.from(tables) };
});

/** The library believes each length that a file gives. */
export function limitReads(file: GeoTIFF): void {
  const { source } = file;
  const fetch = source.fetch.bind(source);
  // The library leaves the failure of each block that nobody waits for any more without a handler.
  const { blockRequests } = source as unknown as { blockRequests: Map<number, Promise<void>> };
  const keep = blockRequests.set.bind(blockRequests);
  blockRequests.set = (id, request) => { request.catch(() => {}); return keep(id, request); };
  source.fetch = async (slices, signal) => {
    if (slices.some(({ offset, length }) => !(offset >= 0 && length >= 0 && length <= MAX_SLICE))) throw new BadDrawing("length");
    const got = await fetch(slices, signal);
    // Past the end of the file the library gives zeros, which would be a white or black place in the drawing.
    if (source.fileSize && slices.some(({ offset, length }) => length > 0 && offset >= source.fileSize!)) throw new BadDrawing("end of file");
    return got;
  };
}

/** Checks what the image says about itself before the tiles of the window are read. Gives the unpacked size of a tile. */
export async function checkTiles(image: GeoTIFFImage, window: number[]): Promise<number> {
  const file = image.fileDirectory;
  const samples = image.getSamplesPerPixel();
  const bits = Array.from((await file.loadValue("BitsPerSample") ?? []) as ArrayLike<number>);
  const compression = Number(await file.loadValue("Compression") ?? PLAIN);
  if (![PLAIN, LZW, JPEG, ...DEFLATE].includes(compression)) throw new BadDrawing(`compression ${compression}`);
  if (!(samples >= 1 && samples <= 5) || bits.length !== samples || bits.some((b) => b !== 8) || Number(image.getSampleFormat()) !== 1) throw new BadDrawing("samples");
  const [width, height, across] = [image.getTileWidth(), image.getTileHeight(), Math.ceil(image.getWidth() / image.getTileWidth())];
  const apart = Number(await file.loadValue("PlanarConfiguration") ?? 1) === 2;
  const size = width * height * (apart ? 1 : samples);
  if (!(width >= 1 && height >= 1 && size <= MAX_TILE)) throw new BadDrawing("tile");
  const [left, top, right, bottom] = [Math.floor(window[0]! / width), Math.floor(window[1]! / height), Math.ceil(window[2]! / width), Math.ceil(window[3]! / height)];
  const tiles = (right - left) * (bottom - top) * (apart ? samples : 1);
  if (!(tiles <= MAX_TILES && tiles * size <= MAX_READ)) throw new BadDrawing("tiles");
  const plane = across * Math.ceil(image.getHeight() / height);
  const name = image.isTiled ? "TileByteCounts" : "StripByteCounts";
  const places = Array.from({ length: tiles }, (_, i) => {
    const row = right - left;
    const inPlane = i % (row * (bottom - top));
    return Math.floor(i / (row * (bottom - top))) * plane + (top + Math.floor(inPlane / row)) * across + left + (inPlane % row);
  });
  const packed = await Promise.all(places.map(async (i) => Number(await file.loadValueIndexed(name, i))));
  if (packed.some((bytes) => !(bytes >= 0 && bytes <= size * 1.5 + 1024))) throw new BadDrawing("tile");
  return size;
}

/** The library asks for all tiles of the window at once and holds them all. This lets it have them in groups, and none after the signal. */
export function readInGroups(file: GeoTIFF, image: GeoTIFFImage, size: number, signal: AbortSignal): void {
  const most = Math.min(256, Math.max(1, Math.floor(MAX_GROUP / size)));
  const read = image.getTileOrStrip.bind(image);
  const waiting: { index: number; go: (problem: Error | null) => Promise<unknown> }[] = [];
  const directory = image.fileDirectory;
  const [across, down] = [Math.ceil(image.getWidth() / image.getTileWidth()), Math.ceil(image.getHeight() / image.getTileHeight())];
  const kind = image.isTiled ? "Tile" : "Strip";
  /** One question for the whole group. Left alone, the library asks for each strip apart, and some servers then break the connection. */
  const fetchGroup = async (group: typeof waiting) => {
    const slices = await Promise.all(group.map(async ({ index }) => ({ offset: Number(await directory.loadValueIndexed(`${kind}Offsets`, index)), length: Number(await directory.loadValueIndexed(`${kind}ByteCounts`, index)) })));
    const { fileSize } = file.source;
    if (fileSize && slices.some((s) => s.offset + s.length > fileSize)) throw new BadDrawing("end of file");
    await file.source.fetch(slices.filter((s) => s.length > 0), signal);
  };
  let busy = false;
  const run = async () => {
    busy = true;
    while (waiting.length) {
      const group = waiting.splice(0, most);
      const problem = signal.aborted ? null : await fetchGroup(group).then(() => null, (error: unknown) => error);
      await Promise.allSettled(group.map(({ go }) => go(problem instanceof BadDrawing ? problem : null)));
    }
    busy = false;
  };
  image.getTileOrStrip = (...args) => new Promise((done, fail) => {
    const [x, y, sample] = args;
    const index = (image.planarConfiguration === 2 ? sample * across * down : 0) + y * across + x;
    waiting.push({ index, go: async (problem) => {
      try {
        if (problem) throw problem;
        signal.throwIfAborted();
        const tile = await read(...args);
        // The library fills a tile left out of the file with zeros, which in these colours is green.
        if (Number(directory.getValue("PhotometricInterpretation")) === YCBCR && Number(await directory.loadValueIndexed(`${kind}ByteCounts`, index)) === 0) {
          const bytes = new Uint8Array(tile.data as ArrayBuffer);
          for (let i = 0; i < bytes.length; i++) if (image.planarConfiguration === 2 ? sample > 0 : i % image.getSamplesPerPixel() > 0) bytes[i] = 128;
        }
        done(tile);
      } catch (error) {
        fail(error);
      }
    } });
    if (!busy) { busy = true; queueMicrotask(() => void run()); }
  });
}
