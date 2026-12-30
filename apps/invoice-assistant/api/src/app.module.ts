import { Module } from "@nestjs/common";
import { CoreModule } from "./core/core.module.ts";
import { FindingsModule } from "./findings/findings.module.ts";
import { ImportsModule } from "./imports/imports.module.ts";
import { InvoicesModule } from "./invoices/invoices.module.ts";
import { OfficeModule } from "./office/office.module.ts";

@Module({ imports: [CoreModule, FindingsModule, ImportsModule, InvoicesModule, OfficeModule] })
export class AppModule {}
