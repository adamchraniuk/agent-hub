import "reflect-metadata";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { Test } from "@nestjs/testing";
import { testDatabase } from "database/testing";
import { type Accounts, ACCOUNTS } from "../accounts/accounts.ts";
import { AppModule } from "../app.module.ts";
import { configureApp } from "../core/configureApp.ts";
import { type Settings, SETTINGS } from "../core/settings.ts";

export const SERVICE_KEY = "test-service-key";
export const PASSWORD = "a long password";

/** The whole service over HTTP, with an empty database of its own. */
export async function startService({ url, ...others }: Pick<Settings, "url"> & Partial<Settings>) {
  const settings: Settings = { url, hubUrl: "http://127.0.0.1:3040/", database: await testDatabase(), secret: "a secret for tests, long enough to be one", serviceKey: SERVICE_KEY, signInsPerMinute: 1000, guestsPerMinute: 1000, ...others };
  const app = (await Test.createTestingModule({ imports: [AppModule] }).overrideProvider(SETTINGS).useValue(settings).compile()).createNestApplication<NestExpressApplication>({ logger: false });
  configureApp(app);
  await app.listen(Number(url.port), url.hostname);
  const accounts = app.get<Accounts>(ACCOUNTS);
  const addPerson = (email: string, role: "user" | "admin" = "user", name = email.split("@")[0]!) => accounts.auth.api.createUser({ body: { email, password: PASSWORD, name, role } }).then(({ user }) => user.id);
  return { app, accounts, addPerson };
}
