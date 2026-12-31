import { PayloadTooLargeException } from "@nestjs/common";
import type { Request } from "express";
import { say } from "language";
import { MAX_FILE_BYTES } from "../../../shared/types.ts";

export async function bodyOf(request: Request): Promise<Uint8Array> {
  const tooLarge = () => new PayloadTooLargeException(say("Plik jest za duży. Limit to 8 MB.", "The file is too large. The limit is 8 MB."));
  if (Number(request.headers["content-length"]) > MAX_FILE_BYTES) throw tooLarge();
  const parts: Buffer[] = [];
  let size = 0;
  for await (const part of request as AsyncIterable<Buffer>) {
    size += part.length;
    if (size > MAX_FILE_BYTES) throw tooLarge();
    parts.push(part);
  }
  return Buffer.concat(parts);
}
