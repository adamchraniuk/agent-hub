import PDFDocument from "pdfkit";
import sharp from "sharp";
import { pictureOf } from "../documents/pages.ts";

/** The first page as a scanner gives it: a picture, and a PDF that holds only that picture. */
export async function scanned(document: Uint8Array): Promise<{ image: Buffer; pdf: () => Promise<Uint8Array<ArrayBuffer>> }> {
  const page = (await pictureOf(document, "application/pdf", 1))!;
  const image = await sharp(page).resize({ height: 1650 }).greyscale().rotate(0.6, { background: "#f4f4f4" }).jpeg({ quality: 62 }).toBuffer();
  return { image, pdf: () => pdfWith(image) };
}

function pdfWith(image: Buffer): Promise<Uint8Array<ArrayBuffer>> {
  const pdf = new PDFDocument({ size: "A4", margin: 0, info: { CreationDate: new Date(0) } });
  const parts: Buffer[] = [];
  pdf.on("data", (part: Buffer) => parts.push(part));
  const done = new Promise<Uint8Array<ArrayBuffer>>((resolve) => pdf.on("end", () => resolve(new Uint8Array(Buffer.concat(parts)))));
  pdf.image(image, 0, 0, { width: 596 }).end();
  return done;
}
