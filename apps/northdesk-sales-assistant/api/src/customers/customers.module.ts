import { Module } from "@nestjs/common";
import { BackofficeModule } from "../backoffice/backoffice.module.ts";
import { CustomersController } from "./customers.controller.ts";
import { CustomersService } from "./customers.service.ts";

@Module({ imports: [BackofficeModule], controllers: [CustomersController], providers: [CustomersService] })
export class CustomersModule {}
