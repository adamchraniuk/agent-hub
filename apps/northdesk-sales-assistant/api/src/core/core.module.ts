import { Global, Inject, Module, type OnApplicationShutdown } from "@nestjs/common";
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR, APP_PIPE } from "@nestjs/core";
import { type Auth, createAuth } from "auth-client";
import { AccessGuard } from "auth-client/nest";
import type { Database } from "database";
import { resolveModel } from "../llm.ts";
import { BodyInterceptor } from "./body.interceptor.ts";
import { ConfigController } from "./config.controller.ts";
import { openNorthdeskDatabase } from "./database.ts";
import { ErrorFilter } from "./error.filter.ts";
import { MeController } from "./me.controller.ts";
import { panelOrigins } from "./networkGuard.ts";
import { AUTH, CHAT_MODEL, CLOCK, DATABASE, ENV, type Env } from "./tokens.ts";
import { UsageInterceptor } from "./usage.interceptor.ts";
import { validationPipe } from "./validation.ts";

/** What every module needs: the environment, the clock, the database, the chat model, the login, and one way to validate and to report errors. */
@Global()
@Module({
  controllers: [ConfigController, MeController],
  providers: [
    { provide: ENV, useValue: process.env },
    { provide: CLOCK, useValue: () => new Date() },
    { provide: DATABASE, useFactory: (env: Env) => openNorthdeskDatabase(env.DATABASE_URL), inject: [ENV] },
    { provide: CHAT_MODEL, useFactory: (env: Env) => resolveModel(env.CHAT_MODEL, "CHAT_MODEL", env), inject: [ENV] },
    { provide: AUTH, useFactory: (env: Env) => createAuth({ url: env.AUTH_URL, origins: panelOrigins(env) }), inject: [ENV] },
    { provide: APP_GUARD, useFactory: (auth: Auth) => new AccessGuard(auth), inject: [AUTH] },
    { provide: APP_INTERCEPTOR, useClass: BodyInterceptor },
    { provide: APP_INTERCEPTOR, useClass: UsageInterceptor },
    { provide: APP_PIPE, useValue: validationPipe },
    { provide: APP_FILTER, useClass: ErrorFilter },
  ],
  exports: [ENV, CLOCK, DATABASE, CHAT_MODEL],
})
export class CoreModule implements OnApplicationShutdown {
  constructor(@Inject(DATABASE) private readonly database: Database) {}

  /** Runs after the server has stopped, so no request is left that would need the database. */
  onApplicationShutdown() {
    return this.database.close();
  }
}
