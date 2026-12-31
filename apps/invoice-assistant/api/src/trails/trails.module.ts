import { Module } from "@nestjs/common";
import { FindingsModule } from "../findings/findings.module.ts";
import { InvoicesModule } from "../invoices/invoices.module.ts";
import { TrailsController } from "./trails.controller.ts";
import { TrailsService } from "./trails.service.ts";

@Module({ imports: [FindingsModule, InvoicesModule], controllers: [TrailsController], providers: [TrailsService] })
export class TrailsModule {}
