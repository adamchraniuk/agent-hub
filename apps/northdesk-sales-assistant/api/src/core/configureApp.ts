import type { NestExpressApplication } from "@nestjs/platform-express";
import { inRequestLanguage } from "./requestLanguage.ts";
import { listenAddress, networkGuard } from "./networkGuard.ts";
import { ENV, type Env } from "./tokens.ts";

/** What the server and the tests set up the same way. */
export function configureApp(app: NestExpressApplication): void {
  app.setGlobalPrefix("api");
  app.disable("x-powered-by");
  app.use(inRequestLanguage);
  app.use(networkGuard(app.get<Env>(ENV)));
  // A chat carries its tool results, so it outgrows Express's 100 kB.
  app.useBodyParser("json", { limit: "20mb" });
}

export const listen = (app: NestExpressApplication, port: number) => app.listen(port, listenAddress(app.get<Env>(ENV)));
