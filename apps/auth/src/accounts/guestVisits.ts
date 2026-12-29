import type { Database } from "database";

/** A browser comes back with its new session in a moment. */
const TIME_TO_RETURN_MS = 60 * 60 * 1000;

/**
 * Remembers which guests came back with their session, and removes those whom nobody can be any more.
 * A guest has no password, so without a session what they made cannot be reached either.
 */
export class GuestVisits {
  constructor(private readonly db: Database) {}

  async cameBack(guestId: string): Promise<void> {
    await this.db.run("INSERT INTO guest_visits VALUES ($1) ON CONFLICT DO NOTHING", [guestId]);
  }

  async sweep(now = Date.now()): Promise<void> {
    await this.db.together(async (db) => {
      const gone = (await db.all<{ id: string }>(
        `SELECT id FROM "user" WHERE "isAnonymous" AND "createdAt" < $1
          AND (id NOT IN (SELECT guest_id FROM guest_visits) OR NOT EXISTS (SELECT 1 FROM session WHERE "userId" = "user".id AND "expiresAt" > $2)) FOR UPDATE SKIP LOCKED`,
        [new Date(now - TIME_TO_RETURN_MS), new Date(now)],
      )).map(({ id }) => id);
      if (!gone.length) return;
      await db.run(`DELETE FROM session WHERE "userId" = ANY($1)`, [gone]);
      await db.run(`DELETE FROM account WHERE "userId" = ANY($1)`, [gone]);
      await db.run(`DELETE FROM guest_visits WHERE guest_id = ANY($1)`, [gone]);
      await db.run(`DELETE FROM "user" WHERE id = ANY($1)`, [gone]);
    });
  }
}
