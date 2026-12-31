import type { NestExpressApplication } from "@nestjs/platform-express";
import { toNodeHandler } from "better-auth/node";
import type { NextFunction, Request, Response } from "express";
import { languageOf, say } from "language";
import { inLanguage } from "language/server";
import { type Accounts, ACCOUNTS } from "../accounts/accounts.ts";
import { type Settings, SETTINGS } from "./settings.ts";

const POLICY = "default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self'; connect-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'";

/** What the server and the tests set up the same way. */
export function configureApp(app: NestExpressApplication): void {
  const { url } = app.get<Settings>(SETTINGS);
  const betterAuth = toNodeHandler(app.get<Accounts>(ACCOUNTS).auth);
  app.disable("x-powered-by");
  app.use(({ headers }: Request, _: Response, next: NextFunction) => inLanguage(languageOf(new Headers({ cookie: headers.cookie ?? "", "accept-language": headers["accept-language"] ?? "" })), next));
  app.use((request: Request, response: Response, next: NextFunction) => {
    response.setHeader("Content-Security-Policy", POLICY);
    response.setHeader("X-Content-Type-Options", "nosniff");
    response.setHeader("Referrer-Policy", "no-referrer");
    // The cookie works for one host. The same page under another name of this computer would look signed out.
    if (request.headers.host === url.host) {
      const { origin } = request.headers;
      return !origin || origin === url.origin ? next() : response.status(403).json({ error: say("Ta strona nie może się tu logować.", "This page may not sign in here.") });
    }
    if (request.method === "GET" && /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(request.headers.host ?? "")) return response.redirect(307, `${url.origin}${request.originalUrl.replace(/^\/+/, "/")}`);
    response.status(403).json({ error: say("Nieznany adres.", "Unknown address.") });
  });
  // Before Nest's body parser: Better Auth reads the body by itself.
  app.use((request: Request, response: Response, next: NextFunction) => (request.path.startsWith("/api/auth/") ? void betterAuth(request, response) : next()));
}
