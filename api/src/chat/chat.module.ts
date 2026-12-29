import { Module } from "@nestjs/common";
import { modelCartridgeHint } from "../agent/agent.ts";
import { BackofficeModule } from "../backoffice/backoffice.module.ts";
import { CHAT_MODEL } from "../core/tokens.ts";
import type { ResolvedModel } from "../llm.ts";
import { QualityModule } from "../quality/quality.module.ts";
import { QUALITY_STORE } from "../quality/tokens.ts";
import { ChatController } from "./chat.controller.ts";
import { ChatService } from "./chat.service.ts";
import { logAndSave } from "./observer.ts";
import { CARTRIDGE_HINT, CHAT_OBSERVER } from "./tokens.ts";

@Module({
  imports: [BackofficeModule, QualityModule],
  controllers: [ChatController],
  providers: [
    ChatService,
    { provide: CHAT_OBSERVER, useFactory: logAndSave, inject: [QUALITY_STORE] },
    {
      provide: CARTRIDGE_HINT,
      useFactory: (chat: ResolvedModel) => (chat.ok ? modelCartridgeHint(chat.model) : null),
      inject: [CHAT_MODEL],
    },
  ],
})
export class ChatModule {}
