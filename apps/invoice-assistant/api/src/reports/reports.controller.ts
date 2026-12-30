import { Controller, Get, Query } from "@nestjs/common";
import type { Identity } from "auth-client";
import { Access, Who } from "auth-client/nest";
import { ReportsService } from "./reports.service.ts";
import { type ReportQuery, reportQuery } from "./schema.ts";

@Access("guest")
@Controller("reports")
export class ReportsController {
  constructor(private readonly reports: ReportsService) {}

  @Get()
  one(@Who() { id }: Identity, @Query({ schema: reportQuery }) { company, month }: ReportQuery) {
    return this.reports.one(id, company, month);
  }
}
