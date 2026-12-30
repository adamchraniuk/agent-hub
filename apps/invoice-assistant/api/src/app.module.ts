import { Module } from "@nestjs/common";
import { CoreModule } from "./core/core.module.ts";
import { InvoicesModule } from "./invoices/invoices.module.ts";
import { OfficeModule } from "./office/office.module.ts";

@Module({ imports: [CoreModule, InvoicesModule, OfficeModule] })
export class AppModule {}
