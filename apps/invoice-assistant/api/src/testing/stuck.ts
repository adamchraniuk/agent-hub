import "reflect-metadata";
import { Test } from "@nestjs/testing";
import { AppModule } from "../app.module.ts";
import { readSettings } from "../core/settings.ts";
import { SETTINGS } from "../core/tokens.ts";
import { type Sources, SOURCES } from "../imports/source.ts";
import { TIMES } from "../imports/worker.ts";

/** A program that takes a job and never ends it, so that a test can kill it in the middle. */
const read = () => {
  console.log("reading");
  return new Promise<never>(() => {});
};
const testing = await Test.createTestingModule({ imports: [AppModule] })
  .overrideProvider(SETTINGS).useValue(readSettings())
  .overrideProvider(SOURCES).useValue({ ksef: { collect: async () => [], read } } satisfies Partial<Sources>)
  .overrideProvider(TIMES).useValue({ look: 50, hold: 1500, pause: 10 })
  .compile();
await testing.createNestApplication({ logger: false }).init();
console.log("ready");
