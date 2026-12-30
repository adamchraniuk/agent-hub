import { Body, Controller, Get, Param, Post, Query } from "@nestjs/common";
import type { Identity } from "auth-client";
import { Access, Who } from "auth-client/nest";
import { FindingsService } from "./findings.service.ts";
import { type Closing, closing, type FindingsQuery, findingsQuery } from "./schema.ts";

@Access("guest")
@Controller("findings")
export class FindingsController {
  constructor(private readonly findings: FindingsService) {}

  @Get()
  list(@Who() { id }: Identity, @Query({ schema: findingsQuery }) query: FindingsQuery) {
    return this.findings.list(id, query);
  }

  @Post(":id/close")
  close(@Who() { id: owner }: Identity, @Param("id") id: string, @Body({ schema: closing }) { reason }: Closing) {
    return this.findings.close(owner, id, reason);
  }

  @Post(":id/reopen")
  reopen(@Who() { id: owner }: Identity, @Param("id") id: string) {
    return this.findings.reopen(owner, id);
  }
}
