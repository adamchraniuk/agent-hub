import { Body, Controller, Get, Param, Post, Query, Res } from "@nestjs/common";
import type { Identity } from "auth-client";
import { Access, Who } from "auth-client/nest";
import type { Response } from "express";
import { say } from "language";
import type { Correction } from "../../../shared/types.ts";
import { csvOf } from "./csv.ts";
import { InvoicesService } from "./invoices.service.ts";
import { correcting, type CsvQuery, csvQuery, type Deciding, deciding, type ListQuery, listQuery, type Paying, paying, type Undoing, undoing } from "./schema.ts";

const OWN_FILE = { "X-Content-Type-Options": "nosniff", "Cache-Control": "private, no-store" };

@Access("guest")
@Controller("invoices")
export class InvoicesController {
  constructor(private readonly invoices: InvoicesService) {}

  @Get()
  list(@Who() { id }: Identity, @Query({ schema: listQuery }) query: ListQuery) {
    return this.invoices.list(id, query);
  }

  @Get("csv")
  async csv(@Who() { id }: Identity, @Query({ schema: csvQuery }) query: CsvQuery, @Res() response: Response) {
    const rows = await this.invoices.approved(id, query);
    response.attachment(`${say("faktury", "invoices")}${query.month ? `-${query.month}` : ""}.csv`).set({ "Content-Type": "text/csv; charset=utf-8", ...OWN_FILE }).send(csvOf(rows));
  }

  @Get(":id")
  one(@Who() { id: owner }: Identity, @Param("id") id: string) {
    return this.invoices.one(owner, id);
  }

  @Post("decide")
  decide(@Who() who: Identity, @Body({ schema: deciding }) { ids, state }: Deciding) {
    return this.invoices.decide(who, ids, state);
  }

  @Post("undo")
  undo(@Who() who: Identity, @Body({ schema: undoing }) { ids }: Undoing) {
    return this.invoices.undo(who, ids);
  }

  @Post(":id/correct")
  correct(@Who() { id: owner }: Identity, @Param("id") id: string, @Body({ schema: correcting }) correction: Correction) {
    return this.invoices.correct(owner, id, correction);
  }

  @Post(":id/paid")
  pay(@Who() { id: owner }: Identity, @Param("id") id: string, @Body({ schema: paying }) { paid }: Paying) {
    return this.invoices.pay(owner, id, paid);
  }

  @Get(":id/original")
  async original(@Who() { id: owner }: Identity, @Param("id") id: string, @Res() response: Response) {
    const { name, type, content } = await this.invoices.original(owner, id);
    response.attachment(name).set({ "Content-Type": type, ...OWN_FILE }).send(content);
  }

  /** For the eyes: a new picture of the page, so nothing that somebody put into the file reaches the browser. */
  @Get(":id/pages/:page")
  async page(@Who() { id: owner }: Identity, @Param("id") id: string, @Param("page") page: string, @Res() response: Response) {
    response.set({ "Content-Type": "image/jpeg", "Content-Security-Policy": "default-src 'none'; sandbox", ...OWN_FILE }).send(await this.invoices.picture(owner, id, page));
  }
}
