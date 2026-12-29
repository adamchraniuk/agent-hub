import type { NestExpressApplication } from "@nestjs/platform-express";

/** What the server and the tests set up the same way. */
export function configureApp(app: NestExpressApplication): void {
  app.setGlobalPrefix("api");
  app.disable("x-powered-by");
  // A chat carries its tool results, so it outgrows Express's 100 kB. Any content type is read as JSON.
  app.useBodyParser("json", { limit: "20mb", type: () => true });
}
