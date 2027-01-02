import { Module } from "@nestjs/common";
import { FindingsModule } from "../findings/findings.module.ts";
import { InvoicesModule } from "../invoices/invoices.module.ts";
import { WaitingController } from "./waiting.controller.ts";
import { WaitingService } from "./waiting.service.ts";

@Module({ imports: [FindingsModule, InvoicesModule], controllers: [WaitingController], providers: [WaitingService] })
export class WaitingModule {}
