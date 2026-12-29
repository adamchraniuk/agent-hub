import { type CanActivate, createParamDecorator, type ExecutionContext, ForbiddenException, ServiceUnavailableException, UnauthorizedException } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { type Auth, AuthUnavailable } from "./auth";
import { languageOf, sayIn } from "language";
import { allows, type Identity, mayUseAgent, type Role } from "./identity";

type Asked = { headers: Record<string, string | string[] | undefined>; identity?: Identity };

/**
 * The least role that may use a route. "agent" is for an account, or for anybody for whom the hub works; "anyone" is a route without a login.
 * On a controller it covers all its routes.
 */
export const Access = Reflector.createDecorator<Role | "agent" | "anyone">();

/** The person who sent the request. */
export const Who = createParamDecorator((_: unknown, context: ExecutionContext) => context.switchToHttp().getRequest<Asked>().identity);

/** Guards every route. One without `@Access` is for admins, so that a forgotten decorator closes a route instead of opening it. */
export class AccessGuard implements CanActivate {
  constructor(private readonly auth: Pick<Auth, "identify">, private readonly reflector = new Reflector()) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const needed = this.reflector.getAllAndOverride(Access, [context.getHandler(), context.getClass()]) ?? "admin";
    if (needed === "anyone") return true;
    const request = context.switchToHttp().getRequest<Asked>();
    const headers = new Headers(Object.entries(request.headers).flatMap(([name, value]) => (value === undefined ? [] : [[name, String(value)] as [string, string]])));
    const said = sayIn(languageOf(headers));
    const identity = await this.auth.identify(headers).catch((error: unknown) => {
      throw error instanceof AuthUnavailable ? new ServiceUnavailableException(said("Logowanie teraz nie działa. Spróbuj za chwilę.", "Signing in does not work now. Try again in a moment.")) : error;
    });
    if (!identity) throw new UnauthorizedException(said("Zaloguj się.", "Sign in."));
    if (!(needed === "agent" ? mayUseAgent(identity) : allows(identity, needed))) throw new ForbiddenException(said("To konto nie ma tu dostępu.", "This account has no access here."));
    request.identity = identity;
    return true;
  }
}
