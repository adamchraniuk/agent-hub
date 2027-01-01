import "reflect-metadata";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { Test } from "@nestjs/testing";
import { type ModelCall, ProviderFailure } from "agent-models";
import { AppModule } from "../app.module.ts";
import { configureApp } from "../core/configureApp.ts";
import { readSettings } from "../core/settings.ts";
import { CLOCK, MODEL, SETTINGS } from "../core/tokens.ts";
import { fakeModel } from "./fakeModel.ts";
import { answerOf, paper, strangers } from "./papers.ts";

/** Answers questions, and reads a text right, but for one digit of VAT. From a picture it does not get everything. */
const model = (async (request) => {
  const { prompt, images, schema } = request;
  if (prompt.includes("<message>")) return fakeModel(request);
  if (prompt.includes("LIMIT")) throw new ProviderFailure("The limit is used up");
  if (prompt.includes(strangers.seller.name)) return { value: schema.parse({ ...answerOf(strangers), buyer: { ...strangers.buyer, taxId: "0051203361" } }), usage: { input: 0, output: 0 } };
  const said = answerOf({ ...paper, number: /nr (\S+)/.exec(prompt)?.[1] ?? paper.number });
  if (prompt.includes("UNDATED")) return { value: schema.parse({ ...said, issuedOn: null }), usage: { input: 0, output: 0 } };
  return { value: schema.parse(images?.length ? { ...said, number: null, gross: null, soldOn: null, dueOn: "unreadable", lines: [{ ...said.lines[0], quantity: null }] } : { ...said, vat: "480.00" }), usage: { input: 0, output: 0 } };
}) as ModelCall;

/** The API with a model that costs nothing, for the tests in a browser. */
const settings = { ...readSettings(), model: "test:model" };
const ahead = process.env.TEST_TODAY ? Date.now() - Date.parse(`${process.env.TEST_TODAY}T08:00:00Z`) : 0;
const testing = await Test.createTestingModule({ imports: [AppModule] }).overrideProvider(SETTINGS).useValue(settings).overrideProvider(CLOCK).useValue(() => new Date(Date.now() - ahead)).overrideProvider(MODEL).useValue(model).compile();
const app = testing.createNestApplication<NestExpressApplication>({ logger: ["warn", "error"] });
configureApp(app);
app.enableShutdownHooks();
await app.listen(Number(settings.api.port), "127.0.0.1");
