import { Module } from "@nestjs/common";
import { AgentModule } from "./agent/agent.module.ts";
import { CoreModule } from "./core/core.module.ts";
import { FindingsModule } from "./findings/findings.module.ts";
import { ImportsModule } from "./imports/imports.module.ts";
import { InvoicesModule } from "./invoices/invoices.module.ts";
import { OfficeModule } from "./office/office.module.ts";

@Module({ imports: [AgentModule, CoreModule, FindingsModule, ImportsModule, InvoicesModule, OfficeModule] })
export class AppModule {}
