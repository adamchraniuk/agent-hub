import { promisify } from "node:util";
import { inflate } from "node:zlib";
import { say } from "language";
import { addDecoder, BaseDecoder, type GeoTIFF, type GeoTIFFImage } from "geotiff";

const LZW = 5;
const PLAIN = 1;
const DEFLATE = [8, 32946];
/** Unpacked bytes. Some towns have strips 22,000 pixels wide, so the size counts and not the side. */
const MAX_TILE = 16_000_000;
const MAX_READ = 400_000_000;
const MAX_TILES = 10_000;
/** The most that a file may ask for at once. */
const MAX_SLICE = 24_000_000;

export class BadDrawing extends Error {
  constructor(what: string) { super(say(`plik z rysunkiem planu jest nietypowy (${what})`, `the file with the plan's drawing is unusual (${what})`)); }
}

type Parameters = ConstructorParameters<typeof BaseDecoder>[0];
const sizeOf = ({ tileWidth, tileHeight, bitsPerSample, planarConfiguration }: Parameters) =>
  tileWidth * tileHeight * (typeof bitsPerSample === "number" || planarConfiguration === 2 ? 1 : bitsPerSample.length);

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
  override decodeBlock(buffer: ArrayBufferLike) { return inTurn(async () => Uint8Array.from(await unzip(new Uint8Array(buffer), { maxOutputLength: sizeOf(this.parameters) + 1024 })).buffer); }
}
addDecoder(PLAIN, async () => Plain);
addDecoder(LZW, async () => Lzw);
addDecoder(DEFLATE, async () => Deflate);

/** The library believes each length that a file gives. */
export function limitReads(file: GeoTIFF): void {
  const { source } = file;
  const fetch = source.fetch.bind(source);
  source.fetch = async (slices, signal) => {
    if (slices.some(({ offset, length }) => !(offset >= 0 && length >= 0 && length <= MAX_SLICE))) throw new BadDrawing("length");
    return fetch(slices, signal);
  };
}

/** Checks what the image says about itself before the tiles of the window are read. */
export async function checkTiles(image: GeoTIFFImage, window: number[]): Promise<void> {
  const file = image.fileDirectory;
  const samples = image.getSamplesPerPixel();
  const bits = Array.from((await file.loadValue("BitsPerSample") ?? []) as ArrayLike<number>);
  const compression = Number(await file.loadValue("Compression") ?? PLAIN);
  if (![PLAIN, LZW, ...DEFLATE].includes(compression)) throw new BadDrawing(`compression ${compression}`);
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
}
