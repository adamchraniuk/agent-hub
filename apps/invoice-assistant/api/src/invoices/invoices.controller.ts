import { Controller, Get, Param, Query } from "@nestjs/common";
import type { Identity } from "auth-client";
import { Access, Who } from "auth-client/nest";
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
}
