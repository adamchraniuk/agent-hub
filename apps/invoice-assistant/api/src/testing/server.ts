import "reflect-metadata";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { Test } from "@nestjs/testing";
import { AppModule } from "../app.module.ts";
import { configureApp } from "../core/configureApp.ts";
import { readSettings } from "../core/settings.ts";
import { MODEL, SETTINGS } from "../core/tokens.ts";
import { fakeModel } from "./fakeModel.ts";

/** The API with a model that understands a few words, for the tests in a browser. */
const settings = { ...readSettings(), model: "test:model" };
const testing = await Test.createTestingModule({ imports: [AppModule] }).overrideProvider(SETTINGS).useValue(settings).overrideProvider(MODEL).useValue(fakeModel).compile();
const app = testing.createNestApplication<NestExpressApplication>();
configureApp(app);
app.enableShutdownHooks();
await app.listen(Number(settings.api.port), "127.0.0.1");
console.log(`API: ${await app.getUrl()}`);
