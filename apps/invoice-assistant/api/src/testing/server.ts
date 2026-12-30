import "reflect-metadata";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { Test } from "@nestjs/testing";
import { type ModelCall, ProviderFailure } from "agent-models";
import { AppModule } from "../app.module.ts";
import { configureApp } from "../core/configureApp.ts";
import { readSettings } from "../core/settings.ts";
import { MODEL } from "../core/tokens.ts";
import { answerOf, paper } from "./papers.ts";

/** Reads a text right, but for one digit of VAT. From a picture it does not get everything. */
const model = (async ({ prompt, images, schema }) => {
  if (prompt.includes("LIMIT")) throw new ProviderFailure("The limit is used up");
  const said = answerOf({ ...paper, number: /nr (\S+)/.exec(prompt)?.[1] ?? paper.number });
  return { value: schema.parse(images?.length ? { ...said, number: null, gross: null, lines: [{ ...said.lines[0], quantity: null }] } : { ...said, vat: "480.00" }), usage: { input: 0, output: 0 } };
}) as ModelCall;

/** The API with a model that costs nothing, for the tests in a browser. */
const testing = await Test.createTestingModule({ imports: [AppModule] }).overrideProvider(MODEL).useValue(model).compile();
const app = testing.createNestApplication<NestExpressApplication>({ logger: ["warn", "error"] });
configureApp(app);
app.enableShutdownHooks();
await app.listen(Number(readSettings().api.port), "127.0.0.1");
