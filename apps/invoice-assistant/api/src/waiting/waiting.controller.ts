import { Controller, Get } from "@nestjs/common";
import type { Identity } from "auth-client";
import { Access, Who } from "auth-client/nest";
import { WaitingService } from "./waiting.service.ts";

@Access("agent")
@Controller("agent")
export class WaitingController {
  constructor(private readonly waiting: WaitingService) {}

  @Get("waiting")
  all(@Who() { id }: Identity) {
    return this.waiting.all(id);
  }
}
