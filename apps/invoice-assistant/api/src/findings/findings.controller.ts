import { Controller, Get, Query } from "@nestjs/common";
import type { Identity } from "auth-client";
import { Access, Who } from "auth-client/nest";
import { FindingsService } from "./findings.service.ts";
import { type FindingsQuery, findingsQuery } from "./schema.ts";

@Access("guest")
@Controller("findings")
export class FindingsController {
  constructor(private readonly findings: FindingsService) {}

  @Get()
  list(@Who() { id }: Identity, @Query({ schema: findingsQuery }) query: FindingsQuery) {
    return this.findings.list(id, query);
  }
}
