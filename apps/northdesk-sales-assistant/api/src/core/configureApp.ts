import type { NestExpressApplication } from "@nestjs/platform-express";
import { inRequestLanguage } from "./requestLanguage.ts";
import { listenAddress, networkGuard } from "./networkGuard.ts";
import { ENV, type Env } from "./tokens.ts";

/** `BodyInterceptor` reads the bodies. */
export const APP_OPTIONS = { bodyParser: false };

/** What the server and the tests set up the same way. */
export function configureApp(app: NestExpressApplication): void {
  app.setGlobalPrefix("api");
  app.disable("x-powered-by");
  app.use(inRequestLanguage);
  app.use(networkGuard(app.get<Env>(ENV)));
}

export const listen = (app: NestExpressApplication, port: number) => app.listen(port, listenAddress(app.get<Env>(ENV)));
