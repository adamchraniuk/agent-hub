import { Body, Controller, Get, HttpCode, Param, Post } from "@nestjs/common";
import type { Identity } from "auth-client";
import { Access, Who } from "auth-client/nest";
import { FindingsService } from "../findings/findings.service.ts";
import { type Settling, settling } from "./schema.ts";
import { WaitingService } from "./waiting.service.ts";

@Access("agent")
@Controller("agent")
export class WaitingController {
  constructor(private readonly waiting: WaitingService, private readonly findings: FindingsService) {}

  @Get("waiting")
  all(@Who() { id }: Identity) {
    return this.waiting.all(id);
  }

  /** Only a Finding can be closed here. The same as closing it in the Invoices. */
  @Post("waiting/:id")
  @HttpCode(200)
  async settle(@Who() { id: owner }: Identity, @Param("id") id: string, @Body({ schema: settling }) { fine }: Settling) {
    await (fine === null ? this.findings.reopen(owner, id) : this.findings.close(owner, id, fine));
    return {};
  }
}
