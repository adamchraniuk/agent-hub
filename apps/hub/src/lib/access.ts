import { readFileSync } from "node:fs";
import { AccessRefused, allows, type Auth, AuthUnavailable, createAuth, type Identity, type Role } from "auth-client";
import { say } from "language";
import { languageHeaders } from "language/server";
import { type AppId, APPS, mayUseApp } from "./apps";
import { config } from "./config";
import type { Acting } from "./contract";
import { AgentProblem } from "./http";
import { Forbidden, NotSignedIn, Unavailable } from "./respond";
import { store } from "./store/db";

const shared = globalThis as typeof globalThis & { hubAuth?: Auth };
export const auth = () => (shared.hubAuth ??= createAuth({ url: config.auth(), serviceKey: () => process.env.AUTH_SERVICE_KEY?.trim() || readFileSync(config.serviceKeyFile(), "utf8").trim() }));

/** The person behind a request, or an error for one who may not do this. Every route of the API begins with it. */
export async function person(request: Pick<Request, "headers">, needed: Role): Promise<Identity> {
  const who = await auth().identify(request.headers).catch((error: unknown) => {
    throw error instanceof AuthUnavailable ? new Unavailable(error.message) : error;
  });
  if (!who) throw new NotSignedIn(say("Zaloguj się albo odśwież stronę.", "Sign in or refresh the page."));
  if (!allows(who, needed)) throw new Forbidden(say("To konto nie ma tu dostępu.", "This account has no access here."));
  await store().adopt(who);
  return who;
}

/** The page only says from which app a message comes, so the right to its agent is checked here. */
export function mustUseApp(who: Identity, app: AppId): void {
  if (!mayUseApp(who, APPS[app])) throw new Forbidden(say("To konto nie ma tu dostępu.", "This account has no access here."));
}

/** What the hub needs to work for a person whose page may be closed. */
export async function actingFor(id: string): Promise<Acting> {
  try {
    const headers = await auth().actFor(id);
    const who = await auth().identify(new Headers(headers));
    if (!who) throw new AuthUnavailable();
    return { id: who.id, role: who.role, headers: { ...headers, ...languageHeaders() } };
  } catch (cause) {
    if (!(cause instanceof AccessRefused)) console.error("Acting for a person failed:", cause);
    throw new AgentProblem(cause instanceof AccessRefused ? cause.message : say("Logowanie teraz nie działa.", "Signing in does not work now."), { cause });
  }
}
