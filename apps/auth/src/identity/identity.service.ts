import { Inject, Injectable } from "@nestjs/common";
import { type Identity, TOKEN_KIND } from "auth-client";
import { type Accounts, ACCOUNTS } from "../accounts/accounts.ts";

type Person = { id: string; name: string; role?: string | null; isAnonymous?: boolean | null; banned?: boolean | null; banExpires?: Date | string | null };

@Injectable()
export class IdentityService {
  constructor(@Inject(ACCOUNTS) private readonly accounts: Accounts) {}

  /** Who has this session; null without one. */
  async identify(headers: Headers): Promise<Identity | null> {
    const session = await this.accounts.auth.api.getSession({ headers });
    return session && this.describe(session.user);
  }

  /** The person the hub works for. A guest who has signed in since then is already the account. */
  async find(id: string): Promise<Identity | null> {
    const { internalAdapter } = await this.accounts.auth.$context;
    const person = (await internalAdapter.findUserById(await this.accounts.guests.accountOf(id))) as Person | null;
    if (!person || (person.banned && !(person.banExpires && new Date(person.banExpires) < new Date()))) return null;
    return this.describe(person);
  }

  async token({ id, role, name, guests }: Identity, via?: "hub"): Promise<string> {
    const { token } = await this.accounts.auth.api.signJWT({ body: { payload: { kind: TOKEN_KIND, sub: id, role, name, guests, ...(via && { via }) } } });
    return token;
  }

  private async describe(person: Person): Promise<Identity> {
    const role = person.isAnonymous ? "guest" : person.role === "admin" ? "admin" : "user";
    return { id: person.id, name: person.name, role, guests: role === "guest" ? [] : await this.accounts.guests.of(person.id), viaHub: false };
  }
}
