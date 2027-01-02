import { Controller, Get, Query } from "@nestjs/common";
import type { Identity } from "auth-client";
import { Access, Who } from "auth-client/nest";
import type { OrderState } from "../../../shared/types.ts";
import { BackofficeService } from "./backoffice.service.ts";
import { type OrderQuery, orderQuery } from "./schema.ts";

/** What the hub asks for a person who follows an order. */
@Access("agent")
@Controller("agent")
export class OrderStateController {
  constructor(private readonly backoffice: BackofficeService) {}

  @Get("order")
  order(@Who() who: Identity, @Query({ schema: orderQuery }) { id }: OrderQuery): Promise<OrderState> {
    return this.backoffice.orderState(who, id);
  }
}
