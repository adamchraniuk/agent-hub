import { Module } from "@nestjs/common";
import { FindingsModule } from "../findings/findings.module.ts";
import { OfficeModule } from "../office/office.module.ts";
import { InvoicesController } from "./invoices.controller.ts";
import { InvoicesService } from "./invoices.service.ts";

@Module({ imports: [FindingsModule, OfficeModule], controllers: [InvoicesController], providers: [InvoicesService], exports: [InvoicesService] })
export class InvoicesModule {}
