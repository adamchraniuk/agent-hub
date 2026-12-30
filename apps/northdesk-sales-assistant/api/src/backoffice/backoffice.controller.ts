import { Body, Controller, Get, HttpCode, Param, Post, Query } from "@nestjs/common";
import { Access } from "auth-client/nest";
import { BackofficeService } from "./backoffice.service.ts";
import { type CountBody, countBody, type DecisionBody, decisionBody, type PageOnly, pageOnly, type StockRequestBody, stockRequestBody } from "./schema.ts";

/** Staff routes: stock, recount requests, order requests and the sales Invoices made of them. */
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
  openOrderRequests() {
    return this.backoffice.openOrderRequests();
  }

  @Get("order-requests/decided")
  decidedOrderRequests(@Query({ schema: pageOnly }) query: PageOnly) {
    return this.backoffice.decidedOrderRequests(query);
  }

  @Get("sales-invoices")
  salesInvoices(@Query({ schema: pageOnly }) query: PageOnly) {
    return this.backoffice.salesInvoices(query);
  }

  @Post("order-requests/:id/decide")
  @HttpCode(200)
  decide(@Param("id") id: string, @Body({ schema: decisionBody }) body: DecisionBody) {
    return this.backoffice.decide(id, body);
  }
}
