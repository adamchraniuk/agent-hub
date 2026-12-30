import { createRequire } from "node:module";
import { GlobalFonts } from "@napi-rs/canvas";
import sharp from "sharp";
import { extractTextItems, getDocumentProxy, inspectPages, renderPageAsImage } from "unpdf";
import { textOf } from "./columns.ts";
import type { Answer, Page } from "./pages.ts";

/** The longest side of a page as a picture. Models make a larger one smaller anyway. */
const SIDE = 2000;
const MAX_PIXELS = 2 ** 28;
/** The canvases of a page hold the picture in it, smaller copies of it and the page. A sheet of A4 scanned at 1200 dots per inch needs about 190 million pixels. */
const MAX_CANVAS_PIXELS = 2 ** 28;
/** The level of `verbosity` of the library; it does not give away its own names for them. */
const WARNINGS = 1;
/** A page with less text than that is a scan, perhaps with a stamp of the scanner. */
const TEXT = 40;

const jpeg = async (picture: Uint8Array) =>
  Buffer.from(await sharp(picture, { limitInputPixels: MAX_PIXELS }).rotate().resize(SIDE, SIDE, { fit: "inside", withoutEnlargement: true }).flatten({ background: "white" }).jpeg({ quality: 85 }).toBuffer()).toString("base64");

class TooLarge extends Error {}

/** The library leaves a picture that is too large or damaged out of the page and only warns, so a scan would come out as an empty sheet. */
let leftOut: Error | null = null;
console.warn = (said: unknown) => {
  if (String(said).includes("exceeded maximum allowed size")) leftOut = new TooLarge("The picture of the scan is too large");
  else if (/Unable to decode (inline )?image/.test(String(said))) leftOut ??= new Error("The picture of the scan is damaged");
};

/** A document may name a font of the computer instead of bringing it, and a server has none. */
function lendFonts() {
  const require = createRequire(import.meta.url);
  for (const [file, names] of [["DejaVuSans", ["sans-serif", "Helvetica", "Arial"]], ["DejaVuSerif", ["serif", "Times", "Times New Roman"]], ["DejaVuSansMono", ["monospace", "Courier", "Courier New"]]] as const) {
    for (const name of names) if (!GlobalFonts.has(name)) GlobalFonts.registerFromPath(require.resolve(`dejavu-fonts-ttf/ttf/${file}.ttf`), name);
  }
}

async function work(content: Uint8Array, type: string, maxPages: number, only: number | null): Promise<Answer> {
  if (type !== "application/pdf") return { pages: [{ image: await jpeg(content) }] };
  const pdf = await getDocumentProxy(content, { verbosity: WARNINGS, maxImageSize: MAX_PIXELS });
  if (pdf.numPages > maxPages) return { refused: "long" };
  const picture = async (number: number): Promise<Page> => {
    const { width, height } = (await pdf.getPage(number)).getViewport({ scale: 1 });
    lendFonts();
    const image = await renderPageAsImage(pdf, number, { canvasImport: () => import("@napi-rs/canvas"), maxCanvasPixels: MAX_CANVAS_PIXELS, ...(width > height ? { width: SIDE } : { height: SIDE }) });
    return { image: await jpeg(image as Uint8Array) };
  };
  if (only !== null) return { pages: only <= pdf.numPages ? [await picture(only)] : [] };
  const { pages } = await inspectPages(pdf);
  const { items } = await extractTextItems(pdf);
  const scan = async (number: number) => {
    leftOut = null;
    const page = await picture(number);
    if (leftOut) throw leftOut;
    return page;
  };
  const read: Page[] = [];
  for (const [at, { textLength, invisibleTextLength }] of pages.entries()) read.push(textLength - invisibleTextLength >= TEXT ? { text: textOf(items[at]!) } : await scan(at + 1));
  return { pages: read };
}

const [type, maxPages, only] = process.argv.slice(2) as [string, string, string?];
const answer = await work(await Bun.stdin.bytes(), type, Number(maxPages), only ? Number(only) : null).catch((error: Error): Answer => {
  const isLarge = error instanceof TooLarge || /maxCanvasPixels|exceeds pixel limit/.test(error.message);
  return { refused: error.name === "PasswordException" ? "locked" : isLarge ? "large" : "broken", why: `${error.name}: ${error.message}` };
});
await Bun.write(Bun.stdout, `\n${JSON.stringify(answer)}`);
process.exit(0);
