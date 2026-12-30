import { Module } from "@nestjs/common";
import { OfficeModule } from "../office/office.module.ts";
import { InvoicesController } from "./invoices.controller.ts";
import { InvoicesService } from "./invoices.service.ts";

@Module({ imports: [OfficeModule], controllers: [InvoicesController], providers: [InvoicesService] })
export class InvoicesModule {}
