import { Module } from "@nestjs/common";
import { OfficeModule } from "../office/office.module.ts";
import { files } from "./files.ts";
import { ImportsController } from "./imports.controller.ts";
import { ImportsService } from "./imports.service.ts";
import { ksef } from "./ksef.ts";
import { SOURCES, type Sources } from "./source.ts";
import { ImportWorker, TIMES, type Times } from "./worker.ts";

@Module({
  imports: [OfficeModule],
  controllers: [ImportsController],
  providers: [
    { provide: SOURCES, useValue: { ksef, file: files } satisfies Sources },
    { provide: TIMES, useValue: { look: 2000, hold: 60_000, pause: 2000 } satisfies Times },
    ImportWorker,
    ImportsService,
  ],
})
export class ImportsModule {}
