import { Module } from "@nestjs/common";
import { ContentsModule } from "../contents/contents.module.ts";
import { FindingsModule } from "../findings/findings.module.ts";
import { ImportsModule } from "../imports/imports.module.ts";
import { InvoicesModule } from "../invoices/invoices.module.ts";
import { MessagesModule } from "../messages/messages.module.ts";
import { OfficeModule } from "../office/office.module.ts";
import { ReportsModule } from "../reports/reports.module.ts";
import { AgentController } from "./agent.controller.ts";
import { AgentService } from "./agent.service.ts";

@Module({ imports: [ContentsModule, FindingsModule, ImportsModule, InvoicesModule, MessagesModule, OfficeModule, ReportsModule], controllers: [AgentController], providers: [AgentService] })
export class AgentModule {}
