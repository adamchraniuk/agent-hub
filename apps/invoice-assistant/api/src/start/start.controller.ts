import { Controller, Get, Query } from "@nestjs/common";
import type { Identity } from "auth-client";
import { Access, Who } from "auth-client/nest";
import { type StartQuery, startQuery } from "./schema.ts";
import { StartService } from "./start.service.ts";

@Access("guest")
@Controller("start")
export class StartController {
  constructor(private readonly start: StartService) {}

  @Get()
  show(@Who() { id }: Identity, @Query({ schema: startQuery }) query: StartQuery) {
    return this.start.show(id, query);
  }
}
