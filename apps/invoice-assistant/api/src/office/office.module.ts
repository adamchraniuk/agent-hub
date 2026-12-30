import { Module } from "@nestjs/common";
import { APP_INTERCEPTOR } from "@nestjs/core";
import { AdoptGuestOffice } from "./adoptGuestOffice.interceptor.ts";
import { OfficeController } from "./office.controller.ts";
import { OfficeService } from "./office.service.ts";

@Module({ controllers: [OfficeController], providers: [OfficeService, { provide: APP_INTERCEPTOR, useClass: AdoptGuestOffice }], exports: [OfficeService] })
export class OfficeModule {}
