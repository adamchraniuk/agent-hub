import { createHash } from "node:crypto";
import { PayloadTooLargeException, UnsupportedMediaTypeException } from "@nestjs/common";
import type { ModelCall } from "agent-models";
import { say } from "language";
import { MAX_XML_BYTES } from "../../../shared/types.ts";
import { readDocument } from "../documents/read.ts";
import { readFa3 } from "./fa3.ts";
import { type Source, XML } from "./source.ts";

/** By the content: a name and a declared type may say anything. */
function typeOf(content: Uint8Array): string {
  const start = Buffer.from(content.subarray(0, 1024)).toString("latin1");
  if (/^\uFEFF?\s*</.test(new TextDecoder().decode(content.subarray(0, 1000)))) return XML;
  if (start.includes("%PDF-")) return "application/pdf";
  if (start.startsWith("\xff\xd8\xff")) return "image/jpeg";
  if (start.startsWith("\x89PNG\r\n\x1a\n")) return "image/png";
  if (/^RIFF[^]{4}WEBP/.test(start)) return "image/webp";
  if (/^[^]{4}ftyp(hei|hev|mif1|msf1)/.test(start)) throw new UnsupportedMediaTypeException(say("Zdjęć HEIC nie da się odczytać. Zapisz je jako JPEG.", "HEIC pictures cannot be read. Save it as JPEG."));
  throw new UnsupportedMediaTypeException(say("To nie jest plik XML, PDF ani zdjęcie JPEG, PNG lub WebP.", "This is not an XML file, a PDF or a picture in JPEG, PNG or WebP."));
}

/** Files that a person adds by hand. */
export const files = (model: ModelCall | null, today: () => string): Source => ({
  collect: async ({ files }) => files.map(({ name, content }) => {
    const type = typeOf(content);
    if (type === XML && content.length > MAX_XML_BYTES) throw new PayloadTooLargeException(say("Plik XML jest za duży. Limit to 1 MB.", "The XML file is too large. The limit is 1 MB."));
    return { key: createHash("sha256").update(content).digest("hex"), name, type, content };
  }),
  read: async (original, signal) => (original.type === XML ? readFa3(original.content) : readDocument(original, model, today(), signal)),
});
