import { Database } from "bun:sqlite";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { AUDIENCE } from "auth-client";
import { betterAuth } from "better-auth";
import { getMigrations } from "better-auth/db/migration";
import { admin, anonymous, jwt } from "better-auth/plugins";
import type { Settings } from "../core/settings.ts";
import { GuestLinks } from "./guestLinks.ts";

export const ACCOUNTS = Symbol("ACCOUNTS");
export const MIN_PASSWORD = 10;
const DAY = 24 * 60 * 60;

/** Accounts, sessions and roles. Better Auth keeps the passwords and cookies; nothing here handles them by hand. */
export async function openAccounts({ url, database, secret, signInsPerMinute }: Settings) {
  if (database !== ":memory:") mkdirSync(dirname(database), { recursive: true, mode: 0o700 });
  const db = new Database(database);
  db.run("PRAGMA journal_mode = WAL");
  db.run("PRAGMA busy_timeout = 3000");
  const guests = new GuestLinks(db);
  const auth = betterAuth({
    appName: "Agent Hub",
    baseURL: url.origin,
    secret,
    database: db,
    telemetry: { enabled: false },
    emailAndPassword: { enabled: true, disableSignUp: true, minPasswordLength: MIN_PASSWORD },
    session: { expiresIn: 30 * DAY, updateAge: DAY },
    // No proxy stands in front of the service, so an address in a header would only be a way around the limit.
    rateLimit: { enabled: true, storage: "database", customRules: { "/sign-in/email": { window: 60, max: signInsPerMinute } } },
    advanced: { cookiePrefix: "agent-hub", useSecureCookies: false, ipAddress: { ipAddressHeaders: [] } },
    // Tokens come from /api/identity, guests from /guest, and nobody signs in as somebody else.
    disabledPaths: ["/token", "/sign-in/anonymous", "/delete-anonymous-user", "/admin/impersonate-user", "/admin/stop-impersonating", "/admin/remove-user"],
    plugins: [
      admin(),
      anonymous({ generateName: () => "Gość", onLinkAccount: ({ anonymousUser, newUser }) => guests.link(anonymousUser.user.id, newUser.user.id) }),
      jwt({ jwt: { issuer: url.origin, audience: AUDIENCE, expirationTime: "5m" } }),
    ],
  });
  await (await getMigrations(auth.options)).runMigrations();
  return { auth, guests, close: () => db.close() };
}
export type Accounts = Awaited<ReturnType<typeof openAccounts>>;
