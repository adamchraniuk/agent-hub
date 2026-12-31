import { expect, test } from "bun:test";
import { fileURLToPath } from "node:url";
import PDFDocument from "pdfkit";
import sharp from "sharp";
import { NotOpened, openDocument, type Opening, typeOf } from "./index.ts";

const PROGRAM = fileURLToPath(new URL("program.ts", import.meta.url));
const open = (content: Uint8Array, how: Partial<Opening> = {}, signal?: AbortSignal) => openDocument(PROGRAM, content, typeOf(content)!, { maxPages: 3, ...how }, signal);
const refusal = (work: Promise<unknown>) => work.then(() => "opened", (error: unknown) => (error instanceof NotOpened ? error.refusal : error));

type Pdf = InstanceType<typeof PDFDocument>;
async function pdfOf(draw: (pdf: Pdf) => void, options: PDFKit.PDFDocumentOptions = {}): Promise<Uint8Array> {
  const pdf = new PDFDocument({ size: "A4", ...options });
  const parts: Buffer[] = [];
  const ended = new Promise((done) => pdf.on("data", (part: Buffer) => parts.push(part)).on("end", done));
  draw(pdf);
  pdf.end();
  await ended;
  return new Uint8Array(Buffer.concat(parts));
}
const WORDS = "Made-up extract from the register, plot 12/3, precinct 0007";
const photo = () => sharp({ create: { width: 3000, height: 1500, channels: 3, background: "#ddd" } }).jpeg().toBuffer();

test("a page with text comes as text, and one without it as a picture", async () => {
  const picture = await photo();
  const pages = await open(await pdfOf((pdf) => { pdf.text(WORDS); pdf.addPage().image(picture, 0, 0, { width: 500 }); }));
  expect(pages[0]).toEqual({ text: WORDS });
  expect(Object.keys(pages[1]!)).toEqual(["image"]);
});

test("a large sheet comes also as a picture, only for those who ask", async () => {
  const sheet = await pdfOf((pdf) => { pdf.text(WORDS); pdf.addPage({ size: "A4" }).text(WORDS); }, { size: "A2" });
  expect((await open(sheet)).map((page) => Object.keys(page))).toEqual([["text"], ["text"]]);
  expect((await open(sheet, { sheets: true })).map((page) => Object.keys(page))).toEqual([["text", "image"], ["text"]]);
});

test("a photo is made smaller", async () => {
  const [page] = await open(new Uint8Array(await photo()));
  expect(await sharp(Buffer.from(page!.image!, "base64")).metadata()).toMatchObject({ format: "jpeg", width: 2000, height: 1000 });
});

test("a file that cannot be opened says why", async () => {
  const said = console.warn;
  console.warn = () => {};
  try {
    expect(await refusal(open(new TextEncoder().encode("%PDF-1.7 not really")))).toBe("broken");
    expect(await refusal(open(await pdfOf((pdf) => pdf.text(WORDS), { userPassword: "secret" })))).toBe("locked");
    expect(await refusal(open(await pdfOf((pdf) => { for (let i = 0; i < 3; i++) pdf.addPage(); })))).toBe("long");
  } finally { console.warn = said; }
});

test("whoever stops the work gets their own reason", async () => {
  const stop = new AbortController();
  const work = refusal(open(await pdfOf((pdf) => pdf.text(WORDS)), {}, stop.signal));
  stop.abort("stopped by a person");
  expect(await work).toBe("stopped by a person");
});

test("the kind of a file is told by its content", () => {
  const starting = (start: string) => typeOf(Buffer.from(start, "latin1"));
  expect(["%PDF-1.7", "\xff\xd8\xff\xe0", "\x89PNG\r\n\x1a\n", "RIFF1234WEBP", "1234ftypheic", "<html>"].map(starting)).toEqual(["application/pdf", "image/jpeg", "image/png", "image/webp", "heic", null]);
});
