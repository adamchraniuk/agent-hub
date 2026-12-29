import { Module } from "@nestjs/common";
import { BackofficeModule } from "../backoffice/backoffice.module.ts";
import { QualityModule } from "../quality/quality.module.ts";
import { FlowController } from "./flow.controller.ts";

@Module({ imports: [BackofficeModule, QualityModule], controllers: [FlowController] })
export class FlowModule {}
