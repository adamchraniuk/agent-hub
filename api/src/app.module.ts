import { Module } from "@nestjs/common";
import { BackofficeModule } from "./backoffice/backoffice.module.ts";
import { ChatModule } from "./chat/chat.module.ts";
import { CoreModule } from "./core/core.module.ts";
import { FlowModule } from "./flow/flow.module.ts";
import { QualityModule } from "./quality/quality.module.ts";
import { ScenariosModule } from "./scenarios/scenarios.module.ts";

@Module({ imports: [CoreModule, BackofficeModule, ChatModule, FlowModule, QualityModule, ScenariosModule] })
export class AppModule {}
