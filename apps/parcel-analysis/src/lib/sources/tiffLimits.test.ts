import { expect, test } from "bun:test";
import { deflateSync, inflateSync } from "node:zlib";
import { type BaseDecoder, getDecoder } from "geotiff";
import type { Polygon } from "../geo/polygon";
import { cutDrawing, PublicClient } from "./planDrawing";
import type { getPublic } from "./publicHttp";
import { checkTiles, unpackJpeg, unpackLzw } from "./tiffLimits";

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
    if (code === 1 << bits) bits++;
    if (code > 4094) { write(256); table = new Map(); [bits, code] = [9, 258]; }
    held = String.fromCharCode(byte);
  }
  write(of(held));
  write(257);
  return Uint8Array.from({ length: Math.ceil(out.length / 8) }, (_, i) => out.slice(i * 8, i * 8 + 8).reduce((sum, bit, k) => sum | (bit << (7 - k)), 0));
}

interface Sheet { width?: number; height?: number; compression?: number; bits?: number[]; tile?: [number, number]; strips?: number; photometric?: number; tables?: Uint8Array; packed: Uint8Array; bytes?: number; next?: "itself"; tags?: [number, number, number, number][] }
/** A drawing of 300 by 300 m whose tiles all point to the same bytes. */
function sheet({ width = 600, height = 600, compression = 1, bits = [8, 8, 8], tile = [600, 600], strips, photometric = bits.length < 3 ? 1 : 2, tables, packed, bytes = packed.length, next, tags = [] }: Sheet): Uint8Array {
  const tiles = Math.ceil(width / tile[0]) * Math.ceil(height / tile[1]);
  const size = { 3: 2, 4: 4, 7: 1, 12: 8 } as Record<number, number>;
  const list: [number, number, number[]][] = [
    [256, 4, [width]], [257, 4, [height]], [258, 3, bits], [259, 3, [compression]], [262, 3, [photometric]], [277, 3, [bits.length]], [284, 3, [1]],
    ...(strips === undefined
      ? [[322, 4, [tile[0]]], [323, 4, [tile[1]]], [324, 4, Array<number>(tiles).fill(0)], [325, 4, Array<number>(tiles).fill(bytes)]]
      : [[273, 4, [0]], [278, 4, [strips]], [279, 4, [bytes]]]) as [number, number, number[]][],
    ...(tables ? [[347, 7, Array.from(tables)]] as [number, number, number[]][] : []),
    [33550, 12, [300 / width, 300 / height, 0]], [33922, 12, [0, 0, 0, 8_500_000, 5_900_300, 0]], [34735, 3, [1, 1, 0, 2, 1024, 0, 1, 1, 3072, 0, 1, 2179]],
  ];
  const head = 8 + 2 + list.length * 12 + 4;
  const extra = list.reduce((sum, [, type, values]) => sum + (values.length * size[type]! > 4 ? values.length * size[type]! : 0), 0);
  const out = new Uint8Array(head + extra + packed.length);
  const view = new DataView(out.buffer);
  const put = (at: number, type: number, values: number[]) => values.forEach((v, i) => (type === 7 ? view.setUint8(at + i, v) : type === 3 ? view.setUint16(at + i * 2, v, true) : type === 4 ? view.setUint32(at + i * 4, v, true) : view.setFloat64(at + i * 8, v, true)));
  out.set([0x49, 0x49, 42, 0, 8, 0, 0, 0]);
  view.setUint16(8, list.length, true);
  let free = head;
  list.find(([tag]) => tag === (strips === undefined ? 324 : 273))![2].fill(head + extra);
  list.forEach(([tag, type, values], i) => {
    const at = 10 + i * 12;
    const length = values.length * size[type]!;
    view.setUint16(at, tag, true);
    view.setUint16(at + 2, type, true);
    view.setUint32(at + 4, tags.find(([t]) => t === tag)?.[2] ?? values.length, true);
    if (length <= 4) put(at + 8, type, values);
    else { view.setUint32(at + 8, free, true); put(free, type, values); free += length; }
  });
  if (next) view.setUint32(10 + list.length * 12, 8, true);
  out.set(packed, head + extra);
  return out;
}

const plot: Polygon = [[[8_500_100, 5_900_100], [8_500_120, 5_900_100], [8_500_120, 5_900_130], [8_500_100, 5_900_130]]];
interface Server { wait?: number; timeout?: number; broken?: Set<number>; asked?: { times: number }; answer?: (from: number, to: number) => { status: number; body: Uint8Array; range?: string }; at?: Polygon }
const cut = (file: Uint8Array, margin = 25, { wait = 0, timeout = 60_000, broken, asked = { times: 0 }, answer, at = plot }: Server = {}) => {
  const proper = (from: number, to: number) => {
    const body = file.slice(from, to + 1);
    return to >= file.length && from > 0 ? { status: 416, body: new Uint8Array() } : { status: 206, body, range: `bytes ${from}-${from + body.length - 1}/${file.length}` };
  };
  const get: typeof getPublic = async (_, { headers, signal }) => {
    await new Promise((next, fail) => { setTimeout(next, wait); signal.addEventListener("abort", () => fail(signal.reason)); });
    asked.times++;
    if (broken?.delete(asked.times)) throw new Error("read ECONNRESET");
    const [, from, to] = /bytes=(\d+)-(\d+)/.exec(new Headers(headers).get("range") ?? "") ?? [];
    const { status, body, range } = (answer ?? proper)(Number(from), Number(to)) as { status: number; body: Uint8Array; range?: string };
    return { status, body, headers: { "content-type": "image/tiff", ...(range && { "content-range": range }) } };
  };
  return cutDrawing({ url: "https://plany.example.pl/a.tif", crs: "EPSG:2179" }, at, "EPSG:2179", [{ margin, outlined: false }], get, timeout);
};
const parametersFor = ([tileWidth, tileHeight]: [number, number]) => ({ tileWidth, tileHeight, bitsPerSample: [8, 8, 8], planarConfiguration: 1, predictor: 1 }) as ConstructorParameters<typeof BaseDecoder>[0];
/** Codes of 12 bits after the table is full, as in a file made to loop. */
const codes = (list: number[]) => {
  let [bits, next] = [9, 258];
  const out: number[] = [];
  for (const code of list) {
    for (let i = bits - 1; i >= 0; i--) out.push((code >> i) & 1);
    if (code === 256) [bits, next] = [9, 257];
    else next++;
    if (next >= (1 << bits) - 1 && bits < 12) bits++;
  }
  return Uint8Array.from({ length: Math.ceil(out.length / 8) }, (_, i) => out.slice(i * 8, i * 8 + 8).reduce((sum, bit, k) => sum | (bit << (7 - k)), 0));
};
const part = (kind: number, ...bytes: number[]) => [0xff, kind, (bytes.length + 2) >> 8, (bytes.length + 2) & 255, ...bytes];
/** A JPEG whose squares of 8 by 8 pixels have one colour each, so that every number comes out exactly as it went in. */
function jpeg(width: number, height: number, channels: number, colour: (x: number, y: number) => number[], { apart = false, frame = 0xc0, said = [width, height] } = {}) {
  const shared = [...part(0xdb, 0, ...Array<number>(64).fill(1)), ...part(0xc4, 0, 0, 0, 0, 12, ...Array<number>(12).fill(0), ...Array.from({ length: 12 }, (_, i) => i)), ...part(0xc4, 0x10, 1, ...Array<number>(15).fill(0), 0)];
  const each = Array.from({ length: channels }, (_, i) => i);
  const bits: number[] = [];
  const write = (value: number, count: number) => { for (let i = count - 1; i >= 0; i--) bits.push((value >> i) & 1); };
  const last = each.map(() => 0);
  for (let y = 0; y < height; y += 8) for (let x = 0; x < width; x += 8) colour(x >> 3, y >> 3).forEach((value, channel) => {
    const step = (value - 128) * 8 - last[channel]!;
    last[channel]! += step;
    const length = step ? 32 - Math.clz32(Math.abs(step)) : 0;
    write(length, 4);
    write(step < 0 ? step + (1 << length) - 1 : step, length);
    write(0, 1);
  });
  while (bits.length % 8) bits.push(1);
  const scan: number[] = [];
  for (let i = 0; i < bits.length; i += 8) {
    const byte = bits.slice(i, i + 8).reduce((sum, bit) => sum * 2 + bit, 0);
    scan.push(byte, ...(byte === 255 ? [0] : []));
  }
  return {
    packed: Uint8Array.from([0xff, 0xd8, ...(apart ? [] : shared), ...part(frame, 8, said[1]! >> 8, said[1]! & 255, said[0]! >> 8, said[0]! & 255, channels, ...each.flatMap((i) => [i, 0x11, 0])), ...part(0xda, channels, ...each.flatMap((i) => [i, 0]), 0, 63, 0), ...scan, 0xff, 0xd9]),
    tables: Uint8Array.from([0xff, 0xd8, ...shared, 0xff, 0xd9]),
  };
}
const picture = Uint8Array.from({ length: 600 * 600 * 3 }, (_, i) => ((i * i) % 7) * 30);

test("LZW gives back what was packed, also after the table was full", () => {
  for (const data of [picture.slice(0, 60_000), new Uint8Array(50_000), Uint8Array.from({ length: 90_000 }, (_, i) => (i * 7919) >> 5)]) expect(unpackLzw(lzw(data), data.length)).toEqual(data);
});

test("the same drawing comes out of each way of packing that is read", async () => {
  const images = await Promise.all([{ packed: picture }, { packed: lzw(picture), compression: 5 }, { packed: deflateSync(picture), compression: 8 }].map(async (s) => (await cut(sheet(s)))![0]!.image));
  expect(images[1]).toEqual(images[0]!);
  expect(images[2]).toEqual(images[0]!);
});

const squares = (x: number, y: number) => [(x * 37) % 256, (y * 53) % 256, ((x + y) * 29) % 256];
const spread = (width: number, height: number, colour: (x: number, y: number) => number[]) => Uint8Array.from(Array.from({ length: width * height }, (_, i) => colour((i % width) >> 3, Math.floor(i / width) >> 3)).flat());

test("JPEG tiles give exactly the colours that were stored, with one, three and four channels, and with the tables apart", async () => {
  const [right] = (await cut(sheet({ packed: spread(600, 600, squares) })))!;
  for (const apart of [false, true]) {
    const three = jpeg(600, 600, 3, squares, { apart });
    expect((await cut(sheet({ compression: 7, packed: three.packed, ...(apart && { tables: three.tables }) })))![0]!.image).toEqual(right!.image);
    const four = jpeg(600, 600, 4, (x, y) => [...squares(x, y), (x * 11) % 256], { apart });
    expect((await cut(sheet({ compression: 7, bits: [8, 8, 8, 8], packed: four.packed, ...(apart && { tables: four.tables }) })))![0]!.image).toEqual(right!.image);
  }
  const grey = (x: number, y: number) => [(x * 37 + y) % 256];
  expect((await cut(sheet({ compression: 7, bits: [8], packed: jpeg(600, 600, 1, grey).packed })))![0]!.image).toEqual((await cut(sheet({ bits: [8], packed: spread(600, 600, grey) })))![0]!.image);
});

test("a JPEG drawing in converted colours keeps its colours, and a tile left out of it is black and not green", async () => {
  const red = jpeg(600, 600, 3, () => [76, 85, 255]).packed;
  const [one] = (await cut(sheet({ compression: 7, photometric: 6, packed: red })))!;
  const [r, g, b] = pixelsOf(one!.image, one!.width, one!.height)(20, 20) as [number, number, number];
  expect([r > 250, g < 4, b < 4]).toEqual([true, true, true]);
  const [empty] = (await cut(sheet({ compression: 7, photometric: 6, packed: red, bytes: 0 })))!;
  expect(pixelsOf(empty!.image, empty!.width, empty!.height)(20, 20)).toEqual([0, 0, 0]);
});

test("the last JPEG strip may have fewer rows, and a JPEG of another size or kind than its tile is refused", async () => {
  const { packed } = jpeg(64, 16, 3, squares);
  const got = await unpackJpeg(packed, undefined, 64, 40, 3);
  expect(got).toEqual(Uint8Array.from([...spread(64, 16, squares), ...new Uint8Array(64 * 24 * 3)]));
  await expect(unpackJpeg(packed, undefined, 32, 16, 3)).rejects.toThrow("JPEG");
  await expect(unpackJpeg(packed, undefined, 64, 8, 3)).rejects.toThrow("JPEG");
  await expect(unpackJpeg(packed, undefined, 64, 16, 4)).rejects.toThrow("JPEG");
  await expect(unpackJpeg(packed.slice(0, -60), undefined, 64, 16, 3)).rejects.toThrow("JPEG");
  await expect(unpackJpeg(jpeg(64, 16, 3, squares, { apart: true }).packed, undefined, 64, 16, 3)).rejects.toThrow("JPEG");
  await expect(unpackJpeg(jpeg(64, 16, 3, squares, { frame: 0xc2 }).packed, undefined, 64, 16, 3)).rejects.toThrow("JPEG");
  await expect(unpackJpeg(new Uint8Array(), undefined, 64, 16, 3)).rejects.toThrow("JPEG");
});

test("a file with one strip of the default height is read", async () => {
  const [whole] = (await cut(sheet({ packed: picture })))!;
  for (const [compression, packed] of [[1, picture], [5, lzw(picture)], [8, deflateSync(picture)]] as const)
    expect((await cut(sheet({ strips: 4_294_967_295, compression, packed })))![0]!.image).toEqual(whole!.image);
});

test("a server that sends the whole file each time, leaves out the range, or breaks a connection once, still gives the drawing", async () => {
  const file = sheet({ packed: picture });
  const [right] = (await cut(file))!;
  const all = { body: file };
  for (const answer of [() => ({ status: 200, ...all }), () => ({ status: 206, ...all }), () => ({ status: 206, ...all, range: `bytes 0-${file.length - 1}/${file.length}` })]) {
    const asked = { times: 0 };
    expect((await cut(file, 25, { answer, asked }))![0]!.image).toEqual(right!.image);
    expect(asked.times).toBe(1);
  }
  expect((await cut(file, 25, { answer: (from, to) => ({ status: 206, body: file.slice(from, to + 1) }) }))![0]!.image).toEqual(right!.image);
  expect((await cut(file, 25, { broken: new Set([1]) }))![0]!.image).toEqual(right!.image);
});

test("an answer with another part than the one asked for is refused", async () => {
  const file = sheet({ packed: picture });
  const part = (from: number, to: number) => ({ status: 206, body: file.slice(from, to + 1), range: `bytes ${from}-${Math.min(to, file.length - 1)}/${file.length}` });
  const wrong: Server["answer"][] = [
    (from, to) => (from ? part(from - 100, to - 100) : part(from, to)),
    (from, to) => (from ? { ...part(from, to), body: file.slice(from, to - 500) } : part(from, to)),
    (from, to) => (from ? part(from, to - 500) : part(from, to)),
  ];
  for (const answer of wrong) await expect(cut(file, 25, { answer })).rejects.toThrow();
});

test("a file cut off by the server without a word is refused, and one that does not give its length is read", async () => {
  const file = sheet({ packed: picture });
  await expect(cut(file, 25, { answer: (from, to) => ({ status: 206, body: from ? file.slice(from, to + 1) : file.slice(0, 30_000) }) })).rejects.toThrow();
  const [right] = (await cut(file))!;
  const answer: Server["answer"] = (from, to) => { const body = file.slice(from, to + 1); return { status: 206, body, range: `bytes ${from}-${from + body.length - 1}/*` }; };
  const got = await cut(file, 25, { answer });
  expect(got![0]!.image).toEqual(right!.image);
});

test("after a short answer without the length nothing past the end is asked for", async () => {
  const file = new Uint8Array(600).fill(7);
  const asked: string[] = [];
  const client = new PublicClient("https://plany.example.pl/a.tif", async (_, { headers }) => {
    const range = new Headers(headers).get("range")!;
    asked.push(range);
    const [from, to] = /(\d+)-(\d+)/.exec(range)!.slice(1).map(Number) as [number, number];
    const body = file.slice(from, to + 1);
    return { status: 206, body, headers: { "content-range": `bytes ${from}-${from + body.length - 1}/*` } };
  }, new AbortController().signal);
  const read = async (from: number, to: number) => {
    const part = await client.request({ headers: { range: `bytes=${from}-${to}` } });
    return [part.status, (await part.getData()).byteLength];
  };
  expect(await read(0, 99)).toEqual([206, 100]);
  expect(await read(100, 999)).toEqual([206, 500]);
  expect(await read(500, 999)).toEqual([206, 100]);
  expect(await read(700, 999)).toEqual([416, 0]);
  expect(asked).toEqual(["bytes=0-99", "bytes=100-999", "bytes=500-599"]);
});

/** The pixels of a PNG that encodePng made. */
const pixelsOf = (png: Uint8Array, width: number, height: number) => {
  const view = Buffer.from(png);
  const rows = inflateSync(view.subarray(41, 41 + view.readUInt32BE(33)));
  return (x: number, y: number) => [...rows.subarray(y * (width * 3 + 1) + 1 + x * 3, y * (width * 3 + 1) + 4 + x * 3)].concat(y < height ? [] : [NaN]);
};

test("at each edge and corner of the sheet every pixel lies where the drawing has it", async () => {
  const [w, h] = [600, 600];
  const color = (x: number, y: number) => [x & 255, y & 255, ((x >> 8) << 4) | (y >> 8)];
  const pixels = Uint8Array.from({ length: w * h * 3 }, (_, i) => color(Math.floor(i / 3) % w, Math.floor(i / 3 / w))[i % 3]!);
  const files = [sheet({ packed: pixels }), sheet({ strips: 600, packed: pixels }), sheet({ compression: 8, packed: deflateSync(pixels) })];
  for (const file of files) for (const x of [1, 5, 140, 274, 279]) for (const y of [1, 5, 140, 264, 269]) {
    const [west, south] = [8_500_000 + x, 5_900_000 + y];
    const [one] = (await cut(file, 25, { at: [[[west, south], [west + 20, south], [west + 20, south + 30], [west, south + 30]]] }))!;
    const [left, right] = [Math.max(0, (x - 25) * 2), Math.min(w, (x + 45) * 2)];
    const [top, bottom] = [Math.max(0, h - (y + 55) * 2), Math.min(h, h - (y - 25) * 2)];
    expect([one!.width, one!.height]).toEqual([right - left, bottom - top]);
    expect(one!.box).toEqual({ minX: 8_500_000 + left / 2, maxX: 8_500_000 + right / 2, minY: 5_900_300 - bottom / 2, maxY: 5_900_300 - top / 2 });
    const at = pixelsOf(one!.image, one!.width, one!.height);
    for (let py = 0; py < one!.height; py += 1) for (const px of [0, 1, 37, one!.width - 2, one!.width - 1]) if (at(px, py).join() !== color(left + px, top + py).join()) throw new Error(`plot ${x},${y}: pixel ${px},${py} is ${at(px, py)} and should be ${color(left + px, top + py)}`);
  }
}, 30_000);

test("a cut of the full drawing is copied and never stretched", async () => {
  const size = 300;
  const color = (x: number, y: number) => [x & 255, y & 255, ((x >> 8) << 4) | (y >> 8)];
  const file = sheet({ width: size, height: size, tile: [size, size], packed: Uint8Array.from({ length: size * size * 3 }, (_, i) => color(Math.floor(i / 3) % size, Math.floor(i / 3 / size))[i % 3]!) });
  for (const x of [240, 245, 251]) for (const y of [26, 45, 240]) {
    const [west, south] = [8_500_000 + x, 5_900_000 + y];
    const [one] = (await cut(file, 25, { at: [[[west, south], [west + 20, south], [west + 20, south + 20], [west, south + 20]]] }))!;
    const [left, top] = [x - 25, Math.max(0, size - y - 45)];
    const at = pixelsOf(one!.image, one!.width, one!.height);
    let wrong = 0;
    for (let py = 0; py < one!.height; py++) for (let px = 0; px < one!.width; px++) if (at(px, py).join() !== color(left + px, top + py).join()) wrong++;
    expect([x, y, one!.box.minX - 8_500_000, wrong]).toEqual([x, y, left, 0]);
  }
});

test("a detailed drawing without smaller copies is read in blocks, with every place where it lies", async () => {
  const [width, height] = [6_000, 6_000];
  // Squares of 100 pixels, so 5 m.
  const colour = (x: number, y: number) => [((x * 7) % 32) * 8, ((y * 11) % 32) * 8, ((x + y) % 2) * 255];
  const rows = new Uint8Array(width * height * 3);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    // One thin line at every tenth pixel must not vanish or take over.
    const value = x % 10 === 0 ? [0, 0, 0] : colour(Math.floor(x / 100), Math.floor(y / 100));
    for (let k = 0; k < 3; k++) rows[(y * width + x) * 3 + k] = value[k]!;
  }
  // The sheet gives all tiles the same bytes, so each strip repeats the first 200 rows.
  const strip = rows.subarray(0, width * 200 * 3);
  let [last, longest] = [performance.now(), 0];
  const file = sheet({ width, height, tile: [width, 200], compression: 8, packed: deflateSync(strip, { level: 1 }) });
  const pulse = setInterval(() => { longest = Math.max(longest, performance.now() - last); last = performance.now(); }, 5);
  const started = last = performance.now();
  const [wide, near] = [(await cut(file, 120))![0]!, (await cut(file, 25))![0]!];
  clearInterval(pulse);
  expect(longest).toBeLessThan((performance.now() - started) / 3);
  expect(near.width).toBe(1_225);
  expect(wide.width / wide.height).toBeCloseTo((wide.box.maxX - wide.box.minX) / (wide.box.maxY - wide.box.minY), 2);
  const at = pixelsOf(wide.image, wide.width, wide.height);
  const metres = (wide.box.maxX - wide.box.minX) / wide.width;
  let checked = 0;
  for (let y = 0; y < wide.height; y += 7) for (let x = 0; x < wide.width; x += 7) {
    const [px, py] = [(wide.box.minX - 8_500_000 + (x + 0.5) * metres) * 20, ((5_900_300 - wide.box.maxY + (y + 0.5) * metres) * 20) % 200];
    if ([px % 100, py % 100].some((v) => v < 15 || v > 85)) continue;
    const right = colour(Math.floor(px / 100), Math.floor(py / 100));
    at(x, y).forEach((value, k) => { if (value > right[k]! + 1 || value < right[k]! * 0.6 - 1) throw new Error(`${x},${y}: ${at(x, y)} should be near ${right}`); });
    checked++;
  }
  expect(checked).toBeGreaterThan(5_000);
}, 30_000);

test("an area that is too large for a very detailed drawing is refused with the reason", async () => {
  await expect(cut(sheet({ width: 20_000, height: 20_000, tile: [1_000, 1_000], compression: 8, packed: deflateSync(new Uint8Array(3_000_000)) }), 120)).rejects.toThrow(/zbyt szczegółowy|too detailed/);
});

test("a tile shorter than it says shows nothing of the server's memory", async () => {
  const size: [number, number] = [304, 304];
  const files = [[8, deflateSync(new Uint8Array(10).fill(7))], [5, lzw(new Uint8Array(10).fill(7))]] as const;
  for (const [compression, packed] of files) for (let round = 0; round < 3; round++) {
    for (let i = 0; i < 60; i++) Buffer.allocUnsafeSlow(304 * 304 * 3 + 1024).fill("SECRET");
    const tile = await (await getDecoder(compression, parametersFor(size))).decode(Uint8Array.from(packed).buffer);
    expect(new Uint8Array(tile as ArrayBuffer).subarray(10).every((b) => b === 0)).toBe(true);
    await cut(sheet({ width: 608, height: 608, tile: size, compression, packed }));
  }
});

test("a file whose last strip is shorter is read whole", async () => {
  const rows = Uint8Array.from({ length: 600 * 600 * 3 }, () => 90);
  expect(await cut(sheet({ strips: 1_000, compression: 8, packed: deflateSync(rows) }), 60)).toHaveLength(1);
});

test("a slow server holds a place in the line no longer than the limit, also before the first tile", async () => {
  const started = performance.now();
  await expect(cut(sheet({ packed: picture }), 25, { wait: 5_000, timeout: 200 })).rejects.toThrow(/na czas|in time/);
  await expect(cut(sheet({ packed: picture }), 25, { wait: 150, timeout: 200 })).rejects.toThrow(/na czas|in time/);
  expect(performance.now() - started).toBeLessThan(1_500);
});

test("a file made to stop the server is refused quickly, and other work goes on", async () => {
  const bad: Record<string, Uint8Array> = {
    "no tile fits": sheet({ width: 40_000, compression: 5, tile: [40_000, 200], packed: lzw(new Uint8Array(20_000)) }),
    "LZW with a code that is not there": sheet({ compression: 5, packed: codes([256, 65, 4093 & 511, 300]) }),
    "deflate larger than its tile": sheet({ compression: 8, packed: deflateSync(new Uint8Array(60_000_000)) }),
    "many wide tiles of the same bytes": sheet({ width: 2_000_000, compression: 5, tile: [2_000_000, 1], packed: lzw(new Uint8Array(20_000)) }),
    "a strip with more rows than the image": sheet({ width: 1_000, height: 300, strips: 100_000, compression: 8, packed: deflateSync(new Uint8Array(100_000_000)) }),
    "PackBits": sheet({ compression: 32773, packed: new Uint8Array(1000).fill(129) }),
    "JPEG": sheet({ compression: 7, packed: new Uint8Array([0xff, 0xd8, 0xff, 0xc0, 0, 17, 8, 0xff, 0xff, 0xff, 0xff, 3]) }),
    "JPEG larger than its tile": sheet({ compression: 7, packed: jpeg(8, 8, 3, squares, { said: [65_000, 65_000] }).packed }),
    "JPEG that is only a beginning": sheet({ compression: 7, packed: jpeg(8, 8, 3, squares, { said: [600, 600] }).packed }),
    "JPEG with millions of shared tables": sheet({ compression: 7, tile: [16, 16], packed: jpeg(16, 16, 3, squares).packed, tables: Uint8Array.from([0xff, 0xd8, ...Array<number[]>(500_000).fill(part(0xdd, 0, 0)).flat(), 0xff, 0xd9]) }),
    "JPEG with many small tables": sheet({ compression: 7, tile: [16, 16], packed: jpeg(16, 16, 3, squares).packed, tables: Uint8Array.from([0xff, 0xd8, ...Array<number[]>(1_000).fill(part(0xdd, 0, 0)).flat(), 0xff, 0xd9]) }),
    "progressive JPEG": sheet({ compression: 7, packed: jpeg(600, 600, 3, squares, { frame: 0xc2 }).packed }),
    "an empty tile of an impossible size": sheet({ tile: [4_000_000_000, 4_000_000_000], packed: new Uint8Array(8), bytes: 0 }),
    "a tile of 4 GB": sheet({ packed: new Uint8Array(8), bytes: 4_000_000_000 }),
    "a tag of 4 GB": sheet({ packed: new Uint8Array(8), tags: [[258, 0, 2_000_000_000, 0]] }),
    "samples of 32 bits": sheet({ bits: [32, 32, 32], packed: new Uint8Array(8) }),
  };
  let [last, longest] = [performance.now(), 0];
  const pulse = setInterval(() => { longest = Math.max(longest, performance.now() - last); last = performance.now(); }, 5);
  const started = performance.now();
  for (const [name, file] of Object.entries(bad)) expect([name, await cut(file).then(() => "read", (error: Error) => (/nietypowy|za duża|larger than|Too large|buffer/i.test(error.message) ? "refused" : error.message))]).toEqual([name, "refused"]);
  clearInterval(pulse);
  expect(performance.now() - started).toBeLessThan(5_000);
  expect(longest).toBeLessThan(500);
});

test("a file whose images go in a circle is still read, and a heavy one lets others work", async () => {
  expect(await cut(sheet({ packed: picture, next: "itself" }))).toHaveLength(1);
  const wide = sheet({ next: "itself", width: 12_000, height: 12_000, tile: [12_000, 60], compression: 5, packed: lzw(new Uint8Array(12_000 * 60 * 3)) });
  let [last, longest] = [performance.now(), 0];
  const pulse = setInterval(() => { longest = Math.max(longest, performance.now() - last); last = performance.now(); }, 5);
  expect(await cut(wide)).toHaveLength(1);
  clearInterval(pulse);
  expect(longest).toBeLessThan(1_000);
}, 20_000);

test("the limits count all tiles of the window together", async () => {
  const image = (width: number, tile: [number, number], counts = 100) => ({
    fileDirectory: { loadValue: async (tag: string) => ({ BitsPerSample: [8, 8, 8, 8], Compression: 5, PlanarConfiguration: 1 })[tag], loadValueIndexed: async () => counts },
    getSamplesPerPixel: () => 4, getSampleFormat: () => 1, getTileWidth: () => tile[0], getTileHeight: () => tile[1], getWidth: () => width, getHeight: () => 20_000, isTiled: false,
  }) as unknown as Parameters<typeof checkTiles>[0];
  await checkTiles(image(21_888, [21_888, 16]), [9_000, 0, 11_000, 2_000]);
  await expect(checkTiles(image(2_000_000, [2_000_000, 1]), [0, 0, 100, 332])).rejects.toThrow("tiles");
  await expect(checkTiles(image(1_000, [1, 1]), [0, 0, 1_000, 1_000])).rejects.toThrow("tiles");
  await expect(checkTiles(image(21_888, [21_888, 16], 4e9), [0, 0, 100, 100])).rejects.toThrow("tile");
});
