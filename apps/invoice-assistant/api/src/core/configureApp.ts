import type { NestExpressApplication } from "@nestjs/platform-express";
import { fromThisApp } from "auth-client";
import type { NextFunction, Request, Response } from "express";
import { languageOf, say } from "language";
import { inLanguage } from "language/server";
import { headersOf } from "./headers.ts";
import type { Settings } from "./settings.ts";
import { SETTINGS } from "./tokens.ts";

/** The agent gets up to ten skills of 6000 characters with each message, and its last card. */
const MAX_JSON = "300kb";

/** What the server and the tests set up the same way. */
export function configureApp(app: NestExpressApplication): void {
  const origins = [app.get<Settings>(SETTINGS).screen.origin];
  app.setGlobalPrefix("api");
  app.disable("x-powered-by");
  app.useBodyParser("json", { limit: MAX_JSON });
  app.use((request: Request, response: Response, next: NextFunction) => {
    const headers = headersOf(request);
    inLanguage(languageOf(headers), () => {
      if (fromThisApp(headers, origins)) return next();
      response.status(403).json({ error: say("Ta strona nie może korzystać z faktur.", "This page may not use the invoices.") });
    });
  });
}
