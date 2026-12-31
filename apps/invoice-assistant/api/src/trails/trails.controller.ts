import { Controller, Get, Query } from "@nestjs/common";
import type { Identity } from "auth-client";
import { Access, Who } from "auth-client/nest";
import { type TrailQuery, trailQuery } from "./schema.ts";
import { TrailsService } from "./trails.service.ts";

@Access("agent")
@Controller("agent")
export class TrailsController {
  constructor(private readonly trails: TrailsService) {}

  @Get("trail")
  one(@Who() { id }: Identity, @Query({ schema: trailQuery }) query: TrailQuery) {
    return this.trails.one(id, query);
  }
}
