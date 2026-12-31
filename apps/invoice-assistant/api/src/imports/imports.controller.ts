import { Body, Controller, Delete, Get, Param, Post, Query, Req } from "@nestjs/common";
import type { Identity } from "auth-client";
import { Access, Who } from "auth-client/nest";
import type { Request } from "express";
import { type Imports, type Joined, SOURCES } from "../../../shared/types.ts";
import { headersOf } from "../core/headers.ts";
import { bodyOf } from "./body.ts";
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
