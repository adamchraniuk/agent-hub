import { Body, Controller, Get, HttpCode, Param, Post } from "@nestjs/common";
import { Access } from "auth-client/nest";
import { BackofficeService } from "./backoffice.service.ts";
import { type CountBody, countBody, type DecisionBody, decisionBody, type StockRequestBody, stockRequestBody } from "./schema.ts";

/** Staff routes: stock, recount requests and order requests. */
@Access("admin")
@Controller()
export class BackofficeController {
  constructor(private readonly backoffice: BackofficeService) {}

  @Get("stock")
  stock() {
    return this.backoffice.stock();
  }

  @Get("stock-requests")
  stockRequests() {
    return this.backoffice.stockRequests();
  }

  @Post("stock-requests")
  @HttpCode(200)
  requestCount(@Body({ schema: stockRequestBody }) body: StockRequestBody) {
    return this.backoffice.requestCount(body);
  }

  @Post("stock-requests/:id/resolve")
  @HttpCode(200)
  resolveCount(@Param("id") id: string, @Body({ schema: countBody }) body: CountBody) {
    return this.backoffice.resolveCount(id, body.countedOnHand);
  }

  @Get("order-requests")
  orderRequests() {
    return this.backoffice.orderRequests();
  }

  @Post("order-requests/:id/decide")
  @HttpCode(200)
  decide(@Param("id") id: string, @Body({ schema: decisionBody }) body: DecisionBody) {
    return this.backoffice.decide(id, body.decision);
  }
}
