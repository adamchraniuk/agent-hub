import { Controller, Get, Param, Query } from "@nestjs/common";
import { Access } from "auth-client/nest";
import { CustomersService } from "./customers.service.ts";
import { type ListQuery, listQuery } from "./schema.ts";

/** Staff routes: the accounts and what each one ordered. */
@Access("admin")
@Controller("customers")
export class CustomersController {
  constructor(private readonly customers: CustomersService) {}

  @Get()
  list(@Query({ schema: listQuery }) { q }: ListQuery) {
    return this.customers.list(q);
  }

  @Get(":id")
  detail(@Param("id") id: string) {
    return this.customers.detail(id);
  }
}
