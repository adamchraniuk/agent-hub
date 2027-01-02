import { Module } from "@nestjs/common";
import { FindingsModule } from "../findings/findings.module.ts";
import { InvoicesModule } from "../invoices/invoices.module.ts";
import { OfficeModule } from "../office/office.module.ts";
import { StartController } from "./start.controller.ts";
import { StartService } from "./start.service.ts";

@Module({ imports: [FindingsModule, InvoicesModule, OfficeModule], controllers: [StartController], providers: [StartService] })
export class StartModule {}
