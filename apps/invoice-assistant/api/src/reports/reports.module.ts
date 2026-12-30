import { Module } from "@nestjs/common";
import { FindingsModule } from "../findings/findings.module.ts";
import { InvoicesModule } from "../invoices/invoices.module.ts";
import { OfficeModule } from "../office/office.module.ts";
import { ReportsController } from "./reports.controller.ts";
import { ReportsService } from "./reports.service.ts";

@Module({ imports: [FindingsModule, InvoicesModule, OfficeModule], controllers: [ReportsController], providers: [ReportsService], exports: [ReportsService] })
export class ReportsModule {}
