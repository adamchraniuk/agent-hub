import { timingSafeEqual } from "node:crypto";
import { say } from "language";
import { Body, Controller, ForbiddenException, Get, Headers as Header, HttpCode, Inject, NotFoundException, Post } from "@nestjs/common";
import type { Identity } from "auth-client";
import { Access, Who } from "auth-client/nest";
import { z } from "zod";
import { type Accounts, ACCOUNTS } from "../accounts/accounts.ts";
import { type Settings, SETTINGS } from "../core/settings.ts";
import { IdentityService } from "./identity.service.ts";

const actForBody = z.strictObject({ id: z.string().min(1).max(100) });

/** Turns a session, or the hub's word, into a signed token that every app can check by itself. */
@Controller("api/identity")
export class IdentityController {
  constructor(private readonly identities: IdentityService, @Inject(ACCOUNTS) private readonly accounts: Accounts, @Inject(SETTINGS) private readonly settings: Settings) {}

  @Get("token")
  @Access("guest")
  async token(@Who() who: Identity) {
    if (who.role === "guest") await this.accounts.visits.cameBack(who.id);
    return { token: await this.identities.token(who) };
  }

  @Post("act-for")
  @HttpCode(200)
  @Access("anyone")
  async actFor(@Header("x-service-key") key: string | undefined, @Body({ schema: actForBody }) { id }: z.infer<typeof actForBody>) {
    if (!same(key ?? "", this.settings.serviceKey)) throw new ForbiddenException(say("Zły klucz usługi.", "Wrong service key."));
    const person = await this.identities.find(id);
    if (!person) throw new NotFoundException("Nie ma takiego konta.");
    return { token: await this.identities.token(person, "hub") };
  }
}

function same(given: string, expected: string): boolean {
  const [a, b] = [Buffer.from(given), Buffer.from(expected)];
  return a.length === b.length && timingSafeEqual(a, b);
}
