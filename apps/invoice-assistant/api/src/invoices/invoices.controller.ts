import { Controller, Get, Param, Query, Res } from "@nestjs/common";
import type { Identity } from "auth-client";
import { Access, Who } from "auth-client/nest";
import type { Response } from "express";
import { InvoicesService } from "./invoices.service.ts";
import { type ListQuery, listQuery } from "./schema.ts";

@Access("guest")
@Controller("invoices")
export class InvoicesController {
  constructor(private readonly invoices: InvoicesService) {}

  @Get()
  list(@Who() { id }: Identity, @Query({ schema: listQuery }) query: ListQuery) {
    return this.invoices.list(id, query);
  }

  @Get(":id")
  one(@Who() { id: owner }: Identity, @Param("id") id: string) {
    return this.invoices.one(owner, id);
  }

  @Get(":id/original")
  async original(@Who() { id: owner }: Identity, @Param("id") id: string, @Res() response: Response) {
    const { name, type, content } = await this.invoices.original(owner, id);
    response.attachment(name).set({ "Content-Type": type, "X-Content-Type-Options": "nosniff", "Cache-Control": "private, no-store" }).send(content);
  }
}
