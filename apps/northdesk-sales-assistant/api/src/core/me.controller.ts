import { Controller, Get, Headers as Header, Inject, ServiceUnavailableException } from "@nestjs/common";
import { type Auth, AuthUnavailable } from "auth-client";
import { Access } from "auth-client/nest";
import type { Me } from "../../../shared/types.ts";
import { AUTH } from "./tokens.ts";

/** The panel asks this first: who is here, and where to sign in. */
@Controller("me")
export class MeController {
  constructor(@Inject(AUTH) private readonly auth: Auth) {}

  @Get()
  @Access("anyone")
  async me(@Header("cookie") cookie = ""): Promise<Me> {
    try {
      const who = await this.auth.identify(new Headers({ cookie }));
      return { login: this.auth.origin, who: who && { name: who.name, role: who.role } };
    } catch (error) {
      throw error instanceof AuthUnavailable ? new ServiceUnavailableException(error.message) : error;
    }
  }
}
