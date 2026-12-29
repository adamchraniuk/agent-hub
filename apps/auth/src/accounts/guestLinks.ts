import type { Queries } from "database";

/** Remembers which account a guest turned into, so that every app can hand over what the guest made. */
export class GuestLinks {
  constructor(private readonly db: Queries) {}

  async link(guestId: string, userId: string): Promise<void> {
    await this.db.run("INSERT INTO guest_links (guest_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING", [guestId, userId]);
  }

  /** The latest ones: a token has to fit in a header, and the apps take over the older ones when they see them. */
  async of(userId: string, limit = 20): Promise<string[]> {
    return (await this.db.all<{ id: string }>("SELECT guest_id AS id FROM guest_links WHERE user_id = $1 ORDER BY linked_at DESC, seq DESC LIMIT $2", [userId, limit])).map(({ id }) => id);
  }

  async accountOf(id: string): Promise<string> {
    return (await this.db.one<{ id: string }>("SELECT user_id AS id FROM guest_links WHERE guest_id = $1", [id]))?.id ?? id;
  }
}
