import type { Database } from "bun:sqlite";

/** Remembers which account a guest turned into, so that every app can hand over what the guest made. */
export class GuestLinks {
  constructor(private readonly db: Database) {
    db.run("CREATE TABLE IF NOT EXISTS guest_links (guest_id TEXT PRIMARY KEY, user_id TEXT NOT NULL, linked_at TEXT NOT NULL)");
    db.run("CREATE INDEX IF NOT EXISTS guest_links_by_user ON guest_links (user_id)");
  }

  link(guestId: string, userId: string): void {
    this.db.query("INSERT OR IGNORE INTO guest_links VALUES (?, ?, ?)").run(guestId, userId, new Date().toISOString());
  }

  /** The latest ones: a token has to fit in a header, and the apps take over the older ones when they see them. */
  of(userId: string, limit = 20): string[] {
    return this.db.query<{ id: string }, [string, number]>("SELECT guest_id AS id FROM guest_links WHERE user_id = ? ORDER BY linked_at DESC, rowid DESC LIMIT ?").all(userId, limit).map(({ id }) => id);
  }

  accountOf(id: string): string {
    return this.db.query<{ id: string }, [string]>("SELECT user_id AS id FROM guest_links WHERE guest_id = ?").get(id)?.id ?? id;
  }
}
