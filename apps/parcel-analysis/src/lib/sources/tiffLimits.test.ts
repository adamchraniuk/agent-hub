import { expect, test } from "bun:test";
import { deflateSync } from "node:zlib";
import { getDecoder } from "geotiff";
import { limitTiff, lzwLength } from "./tiffLimits";

const tile = { tileWidth: 64, tileHeight: 64, bitsPerSample: [8, 8, 8], predictor: 1, planarConfiguration: 1 };
const SIZE = 64 * 64 * 3;
const buffer = (data: Uint8Array) => Uint8Array.from(data).buffer;

/** LZW as TIFF writes it. */
function lzw(data: Uint8Array): Uint8Array {
  let [bits, code, held] = [9, 258, ""];
  const out: number[] = [];
  let table = new Map<string, number>();
  const write = (value: number) => { for (let i = bits - 1; i >= 0; i--) out.push((value >> i) & 1); };
  const of = (text: string) => (text.length === 1 ? text.charCodeAt(0) : table.get(text)!);
  write(256);
  for (const byte of data) {
    const next = held + String.fromCharCode(byte);
    if (next.length === 1 || table.has(next)) { held = next; continue; }
    write(of(held));
    table.set(next, code++);
    if (code === (1 << bits)) bits++;
    if (code > 4094) { write(256); table = new Map(); [bits, code] = [9, 258]; }
    held = String.fromCharCode(byte);
  }
  write(of(held));
  write(257);
  return Uint8Array.from({ length: Math.ceil(out.length / 8) }, (_, i) => out.slice(i * 8, i * 8 + 8).reduce((sum, bit, k) => sum | (bit << (7 - k)), 0));
}

test("a tile that unpacks to what it says is read, a larger one is refused", async () => {
  await limitTiff();
  const picture = Uint8Array.from({ length: SIZE }, (_, i) => (i * i) % 7);
  const deflate = await getDecoder(8, tile as never);
  expect(new Uint8Array(await deflate.decode(buffer(deflateSync(picture))))).toEqual(picture);
  await expect((async () => deflate.decode(buffer(deflateSync(new Uint8Array(50_000_000)))))()).rejects.toThrow();
  const packed = await getDecoder(5, tile as never);
  expect(lzwLength(lzw(picture), Infinity)).toBe(SIZE);
  expect(new Uint8Array(await packed.decode(buffer(lzw(picture)))).slice(0, SIZE)).toEqual(picture);
  await expect((async () => packed.decode(buffer(lzw(new Uint8Array(SIZE * 20)))))()).rejects.toThrow("larger than it says");
  const jpeg = await getDecoder(7, tile as never);
  await expect((async () => jpeg.decode(buffer(new Uint8Array([0xff, 0xd8, 0xff, 0xc0, 0, 17, 8, 0xff, 0xff, 0xff, 0xff, 3]))))()).rejects.toThrow("larger than it says");
});
