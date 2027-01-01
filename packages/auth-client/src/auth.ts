import { createRemoteJWKSet, decodeJwt, errors, jwtVerify } from "jose";
import { languageOf, say, sayIn } from "language";
import { allows, type Identity, isRole, mayUseAgent, type Role } from "./identity";

export const DEFAULT_AUTH_URL = "http://127.0.0.1:3050";
/** Who the tokens are for: every part of the system. */
export const AUDIENCE = "agent-hub";
/** Only the login's own tokens say this. Better Auth can sign others with the same key, where a guest looks like a user. */
export const TOKEN_KIND = "identity";
export const SESSION_COOKIE = "agent-hub.session_token";
/** A change of role or a sign-out reaches every app after this time at the latest. */
const REMEMBER_MS = 30_000;
const TIMEOUT_MS = 5000;
/** Well above the 1000 people at once for whom the system is planned. */
const MAX_REMEMBERED = 10_000;

/** Next.js puts a copy of this file into each of its bundles, so "instanceof" has to know the errors of another copy by name. */
const named = (error: unknown, names: string[]) => error instanceof Error && names.includes(error.name);

/** Of jose, when it did not get the public keys. They say nothing about the token. The generic one is an answer that is not 200 or not JSON. */
const NO_KEYS: string[] = [errors.JOSEError.code, errors.JWKSInvalid.code, errors.JWKSTimeout.code];

/** Why a request goes no further, with the status for the answer. */
export class AccessRefused extends Error {
  override name = "AccessRefused";
  static [Symbol.hasInstance](error: unknown): boolean {
    return named(error, ["AccessRefused", "AuthUnavailable"]);
  }
  constructor(readonly status: 401 | 403 | 503, message: string, options?: ErrorOptions) {
    super(message, options);
  }
}

/** The login service does not answer, so nobody can be let in or turned away. */
export class AuthUnavailable extends AccessRefused {
  override name = "AuthUnavailable";
  static override [Symbol.hasInstance](error: unknown): boolean {
    return named(error, ["AuthUnavailable"]);
  }
  constructor(options?: ErrorOptions) {
    super(503, say("Logowanie teraz nie działa. Spróbuj za chwilę.", "Signing in does not work now. Try again in a moment."), options);
  }
}

/** "agent" is for an account, or for anybody for whom the hub works. */
export type Needed = Role | "agent";

export interface AuthOptions {
  url?: string;
  /** Lets the hub act for a person whose page may be closed. Only the hub has it. */
  serviceKey?: () => string;
  /** Full addresses of other pages that may use a session here, such as a panel with a server of its own. */
  origins?: string[];
}

export type Auth = ReturnType<typeof createAuth>;

export function createAuth({ url = DEFAULT_AUTH_URL, serviceKey, origins = [] }: AuthOptions = {}) {
  const base = new URL(url);
  // Better Auth adds the prefix to a cookie that only HTTPS may carry.
  const cookieName = base.protocol === "https:" ? `__Secure-${SESSION_COOKIE}` : SESSION_COOKIE;
  const keys = createRemoteJWKSet(new URL("/api/auth/jwks", base), { timeoutDuration: TIMEOUT_MS });
  const remembered = new Map<string, { until: number; identity: Promise<Identity | null> }>();

  async function verify(token: string): Promise<Identity | null> {
    try {
      const { payload } = await jwtVerify(token, keys, { issuer: base.origin, audience: AUDIENCE });
      if (payload.kind !== TOKEN_KIND || !payload.sub || !isRole(payload.role)) return null;
      return { id: payload.sub, role: payload.role, name: String(payload.name ?? ""), guests: Array.isArray(payload.guests) ? payload.guests.map(String) : [], viaHub: payload.via === "hub" };
    } catch (cause) {
      if (!(cause instanceof errors.JOSEError) || NO_KEYS.includes(cause.code)) throw new AuthUnavailable({ cause });
      return null;
    }
  }

  async function ask(path: string, init: RequestInit): Promise<string | null> {
    const response = await fetch(new URL(path, base), { ...init, cache: "no-store", redirect: "error", signal: AbortSignal.timeout(TIMEOUT_MS) })
      .catch((cause: unknown) => { throw new AuthUnavailable({ cause }); });
    if (response.status === 401 || response.status === 404) return null;
    if (!response.ok) throw new AuthUnavailable();
    return ((await response.json()) as { token: string }).token;
  }

  async function fromSession(session: string): Promise<Identity | null> {
    const token = await ask("/api/identity/token", { headers: { cookie: `${cookieName}=${session}` } });
    return token ? verify(token) : null;
  }

  function remember(session: string): Promise<Identity | null> {
    const now = Date.now();
    const known = remembered.get(session);
    if (known && known.until > now) return known.identity;
    makeRoom(remembered, now);
    const identity = fromSession(session);
    remembered.set(session, { until: now + REMEMBER_MS, identity });
    // A failure must not be repeated to the next request.
    identity.catch(() => remembered.delete(session));
    return identity;
  }

  /** The browser sends the cookie to every port of this host, so a page from another port must not use it either. */
  const foreign = (headers: Headers) => {
    const origin = headers.get("origin");
    if (!origin || origins.includes(origin)) return false;
    return !URL.canParse(origin) || new URL(origin).host !== headers.get("host");
  };

  const serviceTokens = new Map<string, { until: number; token: string }>();

  /** Who sends this request; null for somebody without a session. */
  async function identify(headers: Headers): Promise<Identity | null> {
    const bearer = /^Bearer (.+)$/i.exec(headers.get("authorization") ?? "")?.[1];
    if (bearer) {
      // A person's own token would outlive a sign-out or a block, so a person comes only with the session.
      const who = await verify(bearer);
      return who?.viaHub ? who : null;
    }
    const session = cookie(headers.get("cookie"), cookieName);
    return session && !foreign(headers) ? remember(session) : null;
  }

  return {
    identify,

    /** The person behind a request, or `AccessRefused` for one who may not do this. */
    async require(headers: Headers, needed: Needed): Promise<Identity> {
      const said = sayIn(languageOf(headers));
      const who = await identify(headers);
      if (!who) throw new AccessRefused(401, said("Zaloguj się albo odśwież stronę.", "Sign in or refresh the page."));
      if (!(needed === "agent" ? mayUseAgent(who) : allows(who, needed))) throw new AccessRefused(403, said("To konto nie ma tu dostępu.", "This account has no access here."));
      return who;
    },

    /** The header with which the hub does a task for a person. */
    async actFor(id: string): Promise<{ authorization: string }> {
      const known = serviceTokens.get(id);
      if (known && known.until > Date.now()) return { authorization: `Bearer ${known.token}` };
      if (!serviceKey) throw new Error("This app has no service key, so it cannot act for anybody.");
      const token = await ask("/api/identity/act-for", {
        method: "POST",
        headers: { "content-type": "application/json", "x-service-key": serviceKey() },
        body: JSON.stringify({ id }),
      });
      if (!token) throw new AccessRefused(403, say("Tego konta już nie ma albo jest wyłączone.", "This account no longer exists or is turned off."));
      makeRoom(serviceTokens, Date.now());
      serviceTokens.set(id, { token, until: Math.min((decodeJwt(token).exp ?? 0) * 1000 - REMEMBER_MS, Date.now() + REMEMBER_MS) });
      return { authorization: `Bearer ${token}` };
    },

    /** The cookie exists for one host only: the same page under "localhost" would not see it. Null when the address is right. */
    canonical(address: string): string | null {
      const page = new URL(address);
      if (page.hostname === base.hostname || !["localhost", "127.0.0.1", "[::1]"].includes(page.hostname)) return null;
      page.hostname = base.hostname;
      return page.href;
    },
    loginUrl: (back: string) => pageUrl(base, "/login", back),
    guestUrl: (back: string) => pageUrl(base, "/guest", back),
    origin: base.origin,
  };
}

/** Drops what is out of date, and then the oldest entries, when a memory is full. */
function makeRoom(memory: Map<string, { until: number }>, now: number): void {
  if (memory.size < MAX_REMEMBERED) return;
  for (const [key, { until }] of memory) if (until <= now) memory.delete(key);
  for (const key of memory.keys()) {
    if (memory.size < MAX_REMEMBERED) return;
    memory.delete(key);
  }
}

function pageUrl(base: URL, path: string, back: string): string {
  const url = new URL(path, base);
  url.searchParams.set("to", back);
  return url.href;
}

function cookie(header: string | null, name: string): string | undefined {
  for (const part of (header ?? "").split(";")) {
    const at = part.indexOf("=");
    if (at > 0 && part.slice(0, at).trim() === name) return part.slice(at + 1).trim();
  }
}
