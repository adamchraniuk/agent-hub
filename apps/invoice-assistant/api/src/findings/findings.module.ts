import { Module } from "@nestjs/common";
import { OfficeModule } from "../office/office.module.ts";
import { FindingsController } from "./findings.controller.ts";
import { FindingsService } from "./findings.service.ts";

@Module({ imports: [OfficeModule], controllers: [FindingsController], providers: [FindingsService], exports: [FindingsService] })
export class FindingsModule {}
