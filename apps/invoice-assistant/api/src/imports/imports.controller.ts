import { Body, Controller, Delete, Get, Param, PayloadTooLargeException, Post, Query, Req } from "@nestjs/common";
import type { Identity } from "auth-client";
import { Access, Who } from "auth-client/nest";
import type { Request } from "express";
import { say } from "language";
import { type Imports, type Joined, MAX_FILE_BYTES, SOURCES } from "../../../shared/types.ts";
import { headersOf } from "../core/headers.ts";
import { CompaniesService } from "./companies.service.ts";
import { ImportsService } from "./imports.service.ts";
import { seesOrders } from "./northdesk.ts";
import { type FileQuery, fileQuery, type Joining, joining, type SourceParam, sourceParam } from "./schema.ts";

@Access("guest")
@Controller("imports")
export class ImportsController {
  constructor(private readonly imports: ImportsService, private readonly companies: CompaniesService) {}

  @Get()
  async list(@Who() person: Identity): Promise<Imports> {
    return { ...(await this.imports.list(person.id)), sources: SOURCES.filter((source) => source !== "northdesk" || seesOrders(person)) };
  }

  /** One file in a request, as its body: a bad one does not stop the others, and together they may be as large as they want. */
  @Post("file")
  async file(@Who() person: Identity, @Query({ schema: fileQuery }) { name }: FileQuery, @Req() request: Request) {
    return this.imports.add("file", { person, headers: headersOf(request), files: [{ name, content: await bodyOf(request) }] });
  }

  @Post(":source")
  collect(@Who() person: Identity, @Param({ schema: sourceParam }) { source }: SourceParam, @Req() request: Request) {
    return this.imports.add(source, { person, headers: headersOf(request), files: [] });
  }

  @Post(":id/retry")
  retry(@Who() { id: owner }: Identity, @Param("id") id: string) {
    return this.imports.retry(owner, id);
  }

  @Post(":id/company")
  company(@Who() { id: owner }: Identity, @Param("id") id: string, @Body({ schema: joining }) body: Joining): Promise<Joined> {
    return this.companies.join(owner, id, body);
  }

  @Delete(":id")
  remove(@Who() { id: owner }: Identity, @Param("id") id: string) {
    return this.imports.remove(owner, id);
  }
}

async function bodyOf(request: Request): Promise<Uint8Array> {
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
