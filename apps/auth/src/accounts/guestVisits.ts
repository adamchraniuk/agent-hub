import type { Database } from "bun:sqlite";

/** A browser comes back with its new session in a moment. */
const TIME_TO_RETURN_MS = 60 * 60 * 1000;

/**
 * Remembers which guests came back with their session, and removes those whom nobody can be any more.
 * A guest has no password, so without a session what they made cannot be reached either.
 */
export class GuestVisits {
  constructor(private readonly db: Database) {
    if (db.query("SELECT 1 FROM sqlite_master WHERE name = 'guest_visits'").get()) return;
    db.run("CREATE TABLE guest_visits (guest_id TEXT PRIMARY KEY)");
    // Nobody wrote down the visits of guests from before this table, so those with a session count as back.
    db.run("INSERT INTO guest_visits SELECT DISTINCT userId FROM session WHERE userId IN (SELECT id FROM user WHERE isAnonymous = 1)");
  }

  cameBack(guestId: string): void {
    this.db.query("INSERT OR IGNORE INTO guest_visits VALUES (?)").run(guestId);
  }

  sweep(now = Date.now()): void {
    const gone = `SELECT id FROM user WHERE isAnonymous = 1 AND createdAt < ?1
      AND (id NOT IN (SELECT guest_id FROM guest_visits) OR NOT EXISTS (SELECT 1 FROM session WHERE userId = user.id AND expiresAt > ?2))`;
    const times = [new Date(now - TIME_TO_RETURN_MS).toISOString(), new Date(now).toISOString()];
    this.db.transaction(() => {
      this.db.query(`DELETE FROM session WHERE userId IN (${gone})`).run(...times);
      this.db.query(`DELETE FROM account WHERE userId IN (${gone})`).run(...times);
      this.db.query(`DELETE FROM user WHERE id IN (${gone})`).run(...times);
      this.db.run("DELETE FROM guest_visits WHERE guest_id NOT IN (SELECT id FROM user)");
    })();
  }
}
