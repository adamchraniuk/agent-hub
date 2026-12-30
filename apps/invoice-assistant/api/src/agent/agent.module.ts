import { Module } from "@nestjs/common";
import { FindingsModule } from "../findings/findings.module.ts";
import { InvoicesModule } from "../invoices/invoices.module.ts";
import { OfficeModule } from "../office/office.module.ts";
import { ReportsModule } from "../reports/reports.module.ts";
import { AgentController } from "./agent.controller.ts";
import { AgentService } from "./agent.service.ts";

@Module({ imports: [FindingsModule, InvoicesModule, OfficeModule, ReportsModule], controllers: [AgentController], providers: [AgentService] })
export class AgentModule {}
