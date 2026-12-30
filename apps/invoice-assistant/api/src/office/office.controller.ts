import { Controller, Get, Post } from "@nestjs/common";
import type { Identity } from "auth-client";
import { Access, Who } from "auth-client/nest";
import { OfficeService } from "./office.service.ts";

@Access("guest")
@Controller("office")
export class OfficeController {
  constructor(private readonly offices: OfficeService) {}

  @Get()
  show(@Who() { id }: Identity) {
    return this.offices.show(id);
  }

  @Post("restore")
  restore(@Who() { id }: Identity) {
    return this.offices.restore(id);
  }
}
