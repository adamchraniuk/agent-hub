import { Module } from "@nestjs/common";
import { OfficeController } from "./office.controller.ts";
import { OfficeService } from "./office.service.ts";

@Module({ controllers: [OfficeController], providers: [OfficeService], exports: [OfficeService] })
export class OfficeModule {}
