import { Module } from "@nestjs/common";
import { AgentModule } from "./agent/agent.module.ts";
import { CoreModule } from "./core/core.module.ts";
import { FindingsModule } from "./findings/findings.module.ts";
import { ImportsModule } from "./imports/imports.module.ts";
import { InvoicesModule } from "./invoices/invoices.module.ts";
import { MessagesModule } from "./messages/messages.module.ts";
import { OfficeModule } from "./office/office.module.ts";
import { ReportsModule } from "./reports/reports.module.ts";
import { StartModule } from "./start/start.module.ts";
import { TrailsModule } from "./trails/trails.module.ts";
import { WaitingModule } from "./waiting/waiting.module.ts";

@Module({ imports: [AgentModule, CoreModule, FindingsModule, ImportsModule, InvoicesModule, MessagesModule, OfficeModule, ReportsModule, StartModule, TrailsModule, WaitingModule] })
export class AppModule {}
