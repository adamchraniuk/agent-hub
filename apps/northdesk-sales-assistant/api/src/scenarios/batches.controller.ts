import { Controller, Get, HttpCode, Param, Post } from "@nestjs/common";
import { Access } from "auth-client/nest";
import { BatchesService } from "./batches.service.ts";

@Access("admin")
@Controller("scenarios/batches")
export class BatchesController {
  constructor(private readonly batches: BatchesService) {}

  @Get()
  list() {
    return this.batches.list();
  }

  @Get(":id")
  detail(@Param("id") id: string) {
    return this.batches.detail(id);
  }

  @Post(":id/baseline")
  @HttpCode(200)
  setBaseline(@Param("id") id: string) {
    return this.batches.setBaseline(id);
  }
}
