import { say } from "language";
import type { Database, Queries } from "database";
import { Conflict } from "../respond";
import { polishDay, type PutOff } from "../waiting/later";

const MAX_KEPT = 2000;

/** What each person has put off on the desk. The agents know nothing of it. */
export class LaterStore {
  constructor(private readonly db: Database) {}

  of(owner: string): Promise<PutOff[]> {
    return this.db.all<PutOff>("SELECT kind, thing AS id, many, until::text AS until FROM put_off WHERE owner = $1", [owner]);
  }

  put(owner: string, things: Omit<PutOff, "until">[], until: string): Promise<void> {
    return this.db.together(async (db) => {
      await db.run("DELETE FROM put_off WHERE owner = $1 AND until <= $2", [owner, polishDay()]);
      for (const { kind, id, many } of things) {
        await db.run("INSERT INTO put_off (owner, kind, thing, many, until) VALUES ($1, $2, $3, $4, $5) ON CONFLICT (owner, kind, thing) DO UPDATE SET many = excluded.many, until = excluded.until", [owner, kind, id, many, until]);
      }
      const { kept } = (await db.one<{ kept: number }>("SELECT COUNT(*) AS kept FROM put_off WHERE owner = $1", [owner]))!;
      if (kept > MAX_KEPT) throw new Conflict(say("Masz już za dużo odłożonych rzeczy. Przywróć część z nich.", "You have put off too many things already. Bring some of them back."));
    }, { lock: `put_off:${owner}` });
  }

  async bringBack(owner: string, things: Pick<PutOff, "kind" | "id">[]): Promise<void> {
    await this.db.together(async (db) => {
      for (const { kind, id } of things) await db.run("DELETE FROM put_off WHERE owner = $1 AND kind = $2 AND thing = $3", [owner, kind, id]);
    }, { lock: `put_off:${owner}` });
  }

  /** What the account itself has put off counts more than what its guest did. */
  async adopt(id: string, guests: string[], db: Queries): Promise<void> {
    await db.run("INSERT INTO put_off (owner, kind, thing, many, until) SELECT DISTINCT ON (kind, thing) $1, kind, thing, many, until FROM put_off WHERE owner = ANY($2) ORDER BY kind, thing, until DESC ON CONFLICT DO NOTHING", [id, guests]);
    await db.run("DELETE FROM put_off WHERE owner = ANY($1)", [guests]);
  }
}
