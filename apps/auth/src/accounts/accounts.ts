import { openAuditLog } from "audit-log";
import { AUDIENCE } from "auth-client";
import { betterAuth } from "better-auth";
import { getMigrations } from "better-auth/db/migration";
import { admin, anonymous, jwt } from "better-auth/plugins";
import { connections, openDatabase } from "database";
import type { Pool } from "pg";
import type { Settings } from "../core/settings.ts";
import { GuestLinks } from "./guestLinks.ts";
import { GuestVisits } from "./guestVisits.ts";
import { keepOwnAccess } from "./ownAccess.ts";
import { actorOf, noted, noteSigning } from "./signEvents.ts";

export const ACCOUNTS = Symbol("ACCOUNTS");
export const MIN_PASSWORD = 10;
const DAY = 24 * 60 * 60;
const HOUR = 60 * 60 * 1000;

export type Person = { id: string; name: string; email: string; role: string | null; banned: boolean };

const SCHEMA = "auth";
const MIGRATIONS = [
  `CREATE TABLE guest_links (guest_id TEXT PRIMARY KEY, user_id TEXT NOT NULL, linked_at TIMESTAMPTZ NOT NULL DEFAULT now(), seq BIGINT GENERATED ALWAYS AS IDENTITY);
   CREATE INDEX guest_links_by_user ON guest_links (user_id, linked_at DESC);
   CREATE TABLE guest_visits (guest_id TEXT PRIMARY KEY);`,
];

/** Better Auth looks at the tables and adds what is missing, so two copies of the service must not do it at once. */
async function oneAtATime(pool: Pool, work: () => Promise<void>): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query("SELECT pg_advisory_lock(hashtextextended('better-auth', 0))");
    await work();
  } finally {
    // Closing the connection also gives back the lock.
    client.release(true);
  }
}

/** Accounts, sessions and roles. Better Auth keeps the passwords and cookies; nothing here handles them by hand. */
export async function openAccounts({ url, database, secret, signInsPerMinute, ipHeader }: Settings) {
  const db = openDatabase({ schema: SCHEMA, migrations: MIGRATIONS, url: database });
  // The schema has to be there before Better Auth looks into it.
  await db.all("SELECT 1");
  const pool = connections(SCHEMA, { url: database });
  const guests = new GuestLinks(db);
  const log = openAuditLog("auth", database);
  const auth = betterAuth({
    appName: "Agent Hub",
    baseURL: url.origin,
    secret,
    database: pool,
    telemetry: { enabled: false },
    emailAndPassword: { enabled: true, disableSignUp: true, minPasswordLength: MIN_PASSWORD },
    session: { expiresIn: 30 * DAY, updateAge: DAY },
    rateLimit: { enabled: true, storage: "database", customRules: { "/sign-in/email": { window: 60, max: signInsPerMinute } } },
    advanced: { cookiePrefix: "agent-hub", useSecureCookies: url.protocol === "https:", ipAddress: { ipAddressHeaders: ipHeader ? [ipHeader] : [] } },
    // Tokens come from /api/identity, guests from /guest, nobody signs in as somebody else, and only an admin names people.
    disabledPaths: ["/update-user", "/token", "/sign-in/anonymous", "/delete-anonymous-user", "/admin/impersonate-user", "/admin/stop-impersonating", "/admin/remove-user"],
    hooks: { before: keepOwnAccess(log), after: noteSigning(log) },
    plugins: [
      admin(),
      anonymous({ generateName: () => "Gość", onLinkAccount: async ({ anonymousUser, newUser }) => {
        await guests.link(anonymousUser.user.id, newUser.user.id);
        await noted(log, { event: "guest-joined", who: actorOf(newUser.user), things: [anonymousUser.user.id] });
      } }),
      jwt({ disableSettingJwtHeader: true, jwt: { issuer: url.origin, audience: AUDIENCE, expirationTime: "5m" } }),
    ],
  });
  await oneAtATime(pool, async () => (await getMigrations(auth.options)).runMigrations());
  const visits = new GuestVisits(db);
  await visits.sweep();
  const sweeping = setInterval(() => void visits.sweep().catch((error: Error) => console.error("Removing guests:", error.message)), HOUR);
  sweeping.unref();
  /** Accounts only: guests come and go by themselves. */
  const people = () => db.all<Person>(`SELECT id, name, email, role, coalesce(banned, false) AS banned FROM "user" WHERE NOT coalesce("isAnonymous", false) ORDER BY lower(name), email`);
  return {
    auth, guests, visits, people, log,
    close: async () => {
      clearInterval(sweeping);
      await Promise.all([db.close(), pool.end(), log.close()]);
    },
  };
}
export type Accounts = Awaited<ReturnType<typeof openAccounts>>;
