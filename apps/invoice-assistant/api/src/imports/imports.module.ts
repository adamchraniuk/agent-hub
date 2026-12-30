import { Module } from "@nestjs/common";
import type { ModelCall } from "agent-models";
import { polishDay } from "../core/polishDay.ts";
import type { Settings } from "../core/settings.ts";
import { type Clock, CLOCK, MODEL, SETTINGS } from "../core/tokens.ts";
import { OfficeModule } from "../office/office.module.ts";
import { CompaniesService } from "./companies.service.ts";
import { files } from "./files.ts";
import { ImportsController } from "./imports.controller.ts";
import { ImportsService } from "./imports.service.ts";
import { ksef } from "./ksef.ts";
import { northdesk } from "./northdesk.ts";
import { SOURCES, type Sources } from "./source.ts";
import { ImportWorker, TIMES, type Times } from "./worker.ts";

@Module({
  imports: [OfficeModule],
  controllers: [ImportsController],
  providers: [
    { provide: SOURCES, useFactory: (settings: Settings, model: ModelCall | null, clock: Clock): Sources => ({ northdesk: northdesk(settings.northdesk), ksef, file: files(model, () => polishDay(clock())) }), inject: [SETTINGS, MODEL, CLOCK] },
    { provide: TIMES, useValue: { look: 2000, hold: 60_000, pause: 2000, answer: 180_000 } satisfies Times },
    ImportWorker,
    ImportsService,
    CompaniesService,
  ],
  exports: [ImportsService, TIMES],
})
export class ImportsModule {}
