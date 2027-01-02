import { Global, Inject, Module, type OnApplicationShutdown } from "@nestjs/common";
import { APP_FILTER, APP_GUARD, APP_PIPE } from "@nestjs/core";
import { type Auth, createAuth } from "auth-client";
import { AccessGuard } from "auth-client/nest";
import type { Database } from "database";
import { openInvoicesDatabase } from "./database.ts";
import { ErrorFilter } from "./error.filter.ts";
import { openModel } from "./model.ts";
import { Originals } from "./originals.ts";
import { readSettings, type Settings } from "./settings.ts";
import { AUTH, CLOCK, DATABASE, MODEL, SETTINGS } from "./tokens.ts";
import { validationPipe } from "./validation.ts";

@Global()
@Module({
  providers: [
    { provide: SETTINGS, useFactory: () => readSettings() },
    { provide: CLOCK, useValue: () => new Date() },
    { provide: DATABASE, useFactory: ({ database }: Settings) => openInvoicesDatabase(database), inject: [SETTINGS] },
    { provide: MODEL, useFactory: ({ model }: Settings) => openModel(model), inject: [SETTINGS] },
    { provide: AUTH, useFactory: ({ auth, screen }: Settings) => createAuth({ url: auth, origins: [screen.origin] }), inject: [SETTINGS] },
    Originals,
    { provide: APP_GUARD, useFactory: (auth: Auth) => new AccessGuard(auth), inject: [AUTH] },
    { provide: APP_PIPE, useValue: validationPipe },
    { provide: APP_FILTER, useClass: ErrorFilter },
  ],
  exports: [CLOCK, DATABASE, MODEL, Originals, SETTINGS],
})
export class CoreModule implements OnApplicationShutdown {
  constructor(@Inject(DATABASE) private readonly database: Database) {}

  /** Runs after the server has stopped, so no request is left that would need the database. */
  onApplicationShutdown() {
    return this.database.close();
  }
}
