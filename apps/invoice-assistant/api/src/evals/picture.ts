import PDFDocument from "pdfkit";
import sharp from "sharp";
import { pictureOf } from "../documents/pages.ts";

const DESK = "#6b5240";

const scan = (page: Buffer, height: number) => sharp(page).resize({ height }).greyscale().rotate(0.6, { background: "#f4f4f4" });

/** The first page as a scanner gives it: a picture, and a PDF that holds only that picture. */
export async function scanned(document: Uint8Array): Promise<{ image: Buffer; pdf: () => Promise<Uint8Array<ArrayBuffer>> }> {
  const page = (await pictureOf(document, "application/pdf", 1))!;
  const image = await scan(page, 1650).jpeg({ quality: 62 }).toBuffer();
  return { image, pdf: () => pdfWith([image]) };
}

/** All the pages of a document in one PDF of pictures. */
export async function scannedPages(document: Uint8Array, count: number, { height = 1650, quality = 62 } = {}): Promise<Uint8Array<ArrayBuffer>> {
  const pages = await Promise.all(Array.from({ length: count }, (_, at) => pictureOf(document, "application/pdf", at + 1)));
  return pdfWith(await Promise.all(pages.map((page) => scan(page!, height).jpeg({ quality }).toBuffer())));
}

/** A good scan, and after it one whose picture has a broken table, so nobody can decode it. */
export async function halfDamagedScan(document: Uint8Array): Promise<Uint8Array<ArrayBuffer>> {
  const { image } = await scanned(document);
  const damaged = Buffer.from(image);
  const table = damaged.indexOf(Buffer.from([0xff, 0xc4])) + 4;
  damaged.fill(0xff, table, table + 20);
  return pdfWith([image, damaged]);
}

/** The first page in black and white, as an office scanner saves it. A sheet of A4 is 7016 pixels high at 600 dots per inch. */
export async function denseScan(document: Uint8Array, height: number): Promise<Uint8Array<ArrayBuffer>> {
  const page = (await pictureOf(document, "application/pdf", 1))!;
  return pdfWith([await sharp(page).resize({ height }).greyscale().threshold(160).png({ palette: true, colours: 2 }).toBuffer()]);
}

/** A sheet held at an angle, with its right edge outside the picture. */
export async function cutPhoto(document: Uint8Array): Promise<Uint8Array<ArrayBuffer>> {
  const page = (await pictureOf(document, "application/pdf", 1))!;
  const sheet = await sharp(page).resize({ height: 1700 }).extend({ top: 70, bottom: 70, left: 70, right: 0, background: DESK }).toBuffer();
  const leaning = await sharp(sheet).affine([[1, 0.05], [0.03, 1]], { background: DESK }).toBuffer();
  const turned = await sharp(leaning).rotate(5, { background: DESK }).toBuffer();
  const { width, height } = await sharp(turned).metadata();
  return new Uint8Array(await sharp(turned).extract({ left: 0, top: 0, width: Math.round(width * 0.825), height }).blur(0.7).jpeg({ quality: 55 }).toBuffer());
}

/** The same numbers on every computer, so that two runs read the same files. */
export function numbers(seed: number) {
  let state = seed;
  return (below: number) => {
    state = (Math.imul(state, 1_103_515_245) + 12_345) >>> 0;
    return Math.floor(((state >>> 8) / 2 ** 24) * below);
  };
}

/** A sheet on a desk, taken by hand. */
export async function photo(sheet: Buffer, kind: "rotated" | "shadow" | "faint", at: number): Promise<Uint8Array<ArrayBuffer>> {
  const some = numbers(at * 31 + 5);
  const angle = kind === "rotated" ? (at % 3 === 0 ? 90 : 4 + some(8)) * (some(2) ? 1 : -1) : some(3) - 1;
  const paper = kind === "faint" ? await sharp(sheet).linear(0.32, 150).toBuffer() : sheet;
  const turned = await sharp(paper).extend({ top: 60, bottom: 60, left: 60, right: 60, background: "#6b5240" }).rotate(angle, { background: "#6b5240" }).toBuffer();
  const { width, height } = await sharp(turned).metadata();
  const across = some(2) ? 'x1="0" x2="1"' : 'x1="1" x2="0"';
  const shade = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><defs><linearGradient id="s" ${across} y1="0" y2="0.7"><stop offset="0.25" stop-color="#1a1a22" stop-opacity="0.72"/><stop offset="0.6" stop-color="#1a1a22" stop-opacity="0.1"/></linearGradient></defs><rect width="100%" height="100%" fill="url(#s)"/></svg>`);
  return new Uint8Array(await sharp(turned).composite(kind === "shadow" ? [{ input: shade }] : []).blur(0.7).jpeg({ quality: 58 }).toBuffer());
}

function pdfWith(images: Buffer[]): Promise<Uint8Array<ArrayBuffer>> {
  const pdf = new PDFDocument({ size: "A4", margin: 0, info: { CreationDate: new Date(0) } });
  const parts: Buffer[] = [];
  pdf.on("data", (part: Buffer) => parts.push(part));
  const done = new Promise<Uint8Array<ArrayBuffer>>((resolve) => pdf.on("end", () => resolve(new Uint8Array(Buffer.concat(parts)))));
  images.forEach((image, at) => {
    if (at) pdf.addPage();
    pdf.image(image, 0, 0, { width: 596 });
  });
  pdf.end();
  return done;
}
