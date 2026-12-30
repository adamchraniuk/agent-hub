import { createHash } from "node:crypto";
import { UnsupportedMediaTypeException } from "@nestjs/common";
import { say } from "language";
import { readFa3 } from "./fa3.ts";
import type { Source } from "./source.ts";

const XML = "application/xml";

/** By the content: a name and a declared type may say anything. */
function typeOf(content: Uint8Array): string {
  if (/^\uFEFF?\s*</.test(new TextDecoder().decode(content.subarray(0, 1000)))) return XML;
  throw new UnsupportedMediaTypeException(say("To nie jest plik XML.", "This is not an XML file."));
}

/** Files that a person adds by hand. */
export const files: Source = {
  collect: async ({ files }) => files.map(({ name, content }) => ({ key: createHash("sha256").update(content).digest("hex"), name, type: typeOf(content), content })),
  read: async ({ content }) => readFa3(content),
};
