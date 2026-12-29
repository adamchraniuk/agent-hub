import { inflateSync } from "node:zlib";
import { addDecoder, type BaseDecoder, getDecoder } from "geotiff";

type Parameters = ConstructorParameters<typeof BaseDecoder>[0];
type Decoder = new (parameters: Parameters) => InstanceType<typeof BaseDecoder>;

const MAX_TILE = 64_000_000;
const TIFF = { lzw: 5, jpeg: 7, deflate: [8, 32946], packBits: 32773 };

export class TooLarge extends Error {}

const sizeOf = ({ tileWidth, tileHeight, bitsPerSample }: Parameters): number => {
  const bits = typeof bitsPerSample === "number" ? [bitsPerSample] : Array.from(bitsPerSample as ArrayLike<number>);
  return Math.ceil((tileWidth * tileHeight * bits.reduce((a, b) => a + b, 0)) / 8);
};

/** Width and height in a JPEG, which its decoder trusts. */
function jpegSize(file: Uint8Array): number {
  for (let i = 2; i + 8 < file.length && file[i] === 0xff;) {
    const kind = file[i + 1]!;
    if (kind >= 0xc0 && kind <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(kind)) return ((file[i + 5]! << 8) | file[i + 6]!) * ((file[i + 7]! << 8) | file[i + 8]!);
    i += 2 + ((file[i + 2]! << 8) | file[i + 3]!);
  }
  return Infinity;
}

/** The length that LZW data unpacks to, counted without unpacking it. */
export function lzwLength(data: Uint8Array, most: number): number {
  const lengths = new Uint32Array(4097);
  let [next, bits, at, before, total] = [258, 9, 0, 0, 0];
  while (at + bits <= data.length * 8) {
    const byte = at >> 3;
    const code = ((((data[byte]! << 16) | ((data[byte + 1] ?? 0) << 8) | (data[byte + 2] ?? 0)) >> (24 - bits - (at & 7))) & ((1 << bits) - 1));
    at += bits;
    if (code === 257) break;
    if (code === 256) {
      [next, bits, before] = [258, 9, 0];
      continue;
    }
    const length = code < 256 ? 1 : code < next ? lengths[code]! : before + 1;
    total += length;
    if (total > most) return total;
    if (before && next < 4096) lengths[next++] = before + 1;
    if (next >= (1 << bits) - 1 && bits < 12) bits++;
    before = length;
  }
  return total;
}

/** A small file can unpack to gigabytes, and the decoders of the library do not stop. These refuse what is larger than the tile says it is. */
async function setUp(): Promise<void> {
  const sample: Parameters = { tileWidth: 1, tileHeight: 1, bitsPerSample: [8], predictor: 1, planarConfiguration: 1 };
  const limited = async (kind: number | number[], fits: (data: Uint8Array, size: number, parameters: Parameters) => boolean, unpack?: (data: Uint8Array, size: number) => ArrayBufferLike) => {
    const Original = (await getDecoder(Array.isArray(kind) ? kind[0]! : kind, sample)).constructor as Decoder;
    class Limited extends Original {
      override decodeBlock(buffer: ArrayBufferLike) {
        const size = sizeOf(this.parameters);
        const data = new Uint8Array(buffer);
        if (size > MAX_TILE || !fits(data, size, this.parameters)) throw new TooLarge("a tile of the drawing is larger than it says");
        return unpack ? unpack(data, size) : super.decodeBlock(buffer);
      }
    }
    return () => addDecoder(kind, async () => Limited as unknown as typeof BaseDecoder);
  };
  const ready = await Promise.all([
    limited(TIFF.deflate, () => true, (data, size) => Uint8Array.from(inflateSync(data, { maxOutputLength: size + 1024 })).buffer),
    limited(TIFF.lzw, (data, size) => lzwLength(data, size + 1024) <= size + 1024),
    limited(TIFF.packBits, (data, size) => data.length <= size * 2 + 1024),
  ]);
  ready.forEach((add) => add());
  const Jpeg = (await getDecoder(TIFF.jpeg, sample)).constructor as Decoder;
  class LimitedJpeg extends Jpeg {
    override decodeBlock(buffer: ArrayBufferLike) {
      const { tileWidth, tileHeight } = this.parameters;
      if (jpegSize(new Uint8Array(buffer)) > Math.min(MAX_TILE / 4, tileWidth * tileHeight)) throw new TooLarge("a tile of the drawing is larger than it says");
      return super.decodeBlock(buffer);
    }
  }
  addDecoder(TIFF.jpeg, async () => LimitedJpeg as unknown as typeof BaseDecoder, async (file) => ({
    tileWidth: Number(await file.loadValue(file.hasTag("StripOffsets") ? "ImageWidth" : "TileWidth")),
    tileHeight: Number(file.hasTag("StripOffsets") ? (await file.loadValue("RowsPerStrip")) || (await file.loadValue("ImageLength")) : await file.loadValue("TileLength")),
    planarConfiguration: Number(await file.loadValue("PlanarConfiguration")), bitsPerSample: await file.loadValue("BitsPerSample") as number[], predictor: 1,
    JPEGTables: await file.loadValue("JPEGTables"),
  }) as Parameters);
  for (const kind of [34887, 50000, 50001]) addDecoder(kind, async () => { throw new TooLarge("a drawing packed in a way that is not read here"); });
}

let ready: Promise<void> | undefined;
export const limitTiff = () => (ready ??= setUp());
