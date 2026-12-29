import { Global, Module } from "@nestjs/common";
import { APP_FILTER, APP_PIPE } from "@nestjs/core";
import { ErrorFilter } from "./error.filter.ts";
import { readSettings, SETTINGS } from "./settings.ts";
import { validationPipe } from "./validation.ts";

@Global()
@Module({
  providers: [
    { provide: SETTINGS, useFactory: () => readSettings() },
    { provide: APP_PIPE, useValue: validationPipe },
    { provide: APP_FILTER, useClass: ErrorFilter },
  ],
  exports: [SETTINGS],
})
export class CoreModule {}
