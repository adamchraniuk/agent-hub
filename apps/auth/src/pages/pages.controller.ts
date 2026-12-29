import { join } from "node:path";
import { Controller, ForbiddenException, Get, Header, Inject, NotFoundException, Param, Query, Req, Res } from "@nestjs/common";
import { Access } from "auth-client/nest";
import type { Request, Response } from "express";
import { say } from "language";
import { type Accounts, ACCOUNTS } from "../accounts/accounts.ts";
import { type Settings, SETTINGS } from "../core/settings.ts";
import { IdentityService } from "../identity/identity.service.ts";
import { loginPage } from "./login.ts";
import { NewGuests } from "./newGuests.ts";
import { peoplePage } from "./people.ts";

const ASSETS = new Set(["style.css", "language.js", "login.js", "people.js"]);

@Controller()
@Access("anyone")
export class PagesController {
  private readonly newGuests: NewGuests;

  constructor(
    private readonly identities: IdentityService,
    @Inject(ACCOUNTS) private readonly accounts: Accounts,
    @Inject(SETTINGS) private readonly settings: Settings,
  ) {
    this.newGuests = new NewGuests(settings.guestsPerMinute);
  }

  @Get(["/", "login"])
  @Header("Cache-Control", "no-store")
  async login(@Req() request: Request, @Query("to") to: unknown) {
    return loginPage(await this.identities.identify(headersOf(request)), this.back(to));
  }

  @Get("accounts")
  async people(@Req() request: Request, @Res() response: Response) {
    const who = await this.identities.identify(headersOf(request));
    response.setHeader("Cache-Control", "no-store");
    if (who?.role === "user") return response.redirect(303, this.settings.hubUrl);
    if (who?.role !== "admin") return response.redirect(303, `/login?to=${encodeURIComponent(`${this.settings.url.origin}/accounts`)}`);
    response.type("html").send(peoplePage(who, await this.accounts.people(), this.settings.hubUrl));
  }

  /** Gives a new visitor a guest's session and sends them back. */
  @Get("guest")
  async guest(@Req() request: Request, @Res() response: Response, @Query("to") to: unknown) {
    const headers = headersOf(request);
    if (!(await this.identities.identify(headers))) {
      if (!opensPage(request)) throw new ForbiddenException(say("Ten adres otwiera się tylko jako strona.", "This address opens only as a page."));
      const { ipHeader } = this.settings;
      if (!this.newGuests.allow((ipHeader && request.get(ipHeader)) || "")) return response.status(429).type("text/plain").send(say("Za dużo nowych gości naraz. Spróbuj za minutę.", "Too many new guests at once. Try again in a minute."));
      const made = await this.accounts.auth.api.signInAnonymous({ headers, asResponse: true });
      response.setHeader("Set-Cookie", made.headers.getSetCookie());
    }
    response.setHeader("Cache-Control", "no-store");
    response.redirect(303, this.back(to));
  }

  @Get("assets/:name")
  asset(@Param("name") name: string, @Res() response: Response) {
    if (!ASSETS.has(name)) throw new NotFoundException(say("Nie ma takiego pliku.", "There is no such file."));
    // With a full path, express would refuse a copy of the project that lies in a folder like ".worktrees".
    response.sendFile(name, { root: join(import.meta.dir, "assets") });
  }

  /** Only an app of this system may be the way back: the same host, on any port. */
  private back(to: unknown): string {
    if (typeof to === "string" && URL.canParse(to)) {
      const { protocol, hostname, href, username, password } = new URL(to);
      if (protocol === this.settings.url.protocol && hostname === this.settings.url.hostname && !username && !password) return href;
    }
    return this.settings.hubUrl;
  }
}

/** A picture or a script on another website must not make guests. Programs without these headers count towards the limit. */
const opensPage = (request: Request) => {
  const [mode, dest] = [request.get("sec-fetch-mode"), request.get("sec-fetch-dest")];
  return (!mode || mode === "navigate") && (!dest || dest === "document");
};
const headersOf = (request: Request) => new Headers(request.headers.cookie ? { cookie: request.headers.cookie } : {});
