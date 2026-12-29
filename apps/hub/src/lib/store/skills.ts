import type { Identity } from "auth-client";
import type { Database, Queries } from "database";
import { type Both, inSpoken, say } from "language";
import { z } from "zod";
import { AGENT_IDS, agentNames, type Skill, type SkillOwner, type SkillRow, type SkillView } from "../contract";
import { Conflict, Forbidden, NotFound } from "../respond";

/** The agents accept no more than this with one message. */
export const MAX_ACTIVE = 10;
export const MAX_CONTENT = 6000;

const field = (name: Both, max: number) => z.string().trim().min(1, { error: () => `${inSpoken(name)}: ${say("to pole jest puste.", "this field is empty.")}` }).max(max, { error: () => `${inSpoken(name)}: ${say(`najwyżej ${max} znaków.`, `at most ${max} characters.`)}` });
export const skillText = z.strictObject({
  name: field({ pl: "Nazwa", en: "Name" }, 80),
  description: field({ pl: "Kiedy używać", en: "When to use it" }, 300),
  content: field({ pl: "Treść", en: "Content" }, MAX_CONTENT),
  note: z.string().trim().max(200, { error: () => say("Co się zmieniło: najwyżej 200 znaków.", "What has changed: at most 200 characters.") }).default(""),
});
export type SkillText = z.infer<typeof skillText>;
export const skillSettings = z.strictObject({ enabled: z.boolean(), shared: z.boolean(), agents: z.array(z.enum([...AGENT_IDS, "hub"])).transform((all) => [...new Set(all)]) });
type Settings = z.infer<typeof skillSettings>;
type Person = Pick<Identity, "id" | "role">;

const slug = (name: string) => name.toLowerCase().replaceAll("ł", "l").normalize("NFKD").replace(/\p{M}/gu, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "skill";

const ROW = `SELECT s.id, s.version, s.enabled, s.agents, s.shared, s.owner, v.name, v.description, v.content, v.created_at AS "updatedAt" FROM skills s JOIN skill_versions v ON v.skill_id = s.id AND v.version = s.version`;
type Found = Omit<SkillRow, "mine"> & { content: string; owner: string | null };
/** A limit and a free id are checked before they are used, so skills change one at a time. They change rarely. */
const LOCK = { lock: "skills" };
const seenBy = (who: Person, { owner, ...skill }: Found) => ({ ...skill, mine: owner === who.id });

/**
 * The instructions that people write for the agents. A saved version never changes: every edit, also going back, adds a new one.
 * A skill works only in its writer's conversations until an admin shares it. From then on only admins change it, because it speaks to everyone's agents.
 */
export class SkillStore {
  constructor(private readonly db: Database) {}

  async list(who: Person): Promise<SkillRow[]> {
    return (await this.db.all<Found>(`${ROW} WHERE $1 OR s.owner = $2 ORDER BY v.name`, [who.role === "admin", who.id])).map((found) => { const { content: _, ...rest } = seenBy(who, found); return rest; });
  }

  /** Somebody else's skill looks like one that does not exist. */
  private async find(db: Queries, id: string, who: Person): Promise<Found> {
    const found = await db.one<Found>(`${ROW} WHERE s.id = $1 AND ($2 OR s.owner = $3)`, [id, who.role === "admin", who.id]);
    if (!found) throw new NotFound(say("Nie ma takiego skilla.", "There is no such skill."));
    return found;
  }

  private async change(db: Queries, id: string, who: Person): Promise<Found> {
    const found = await this.find(db, id, who);
    if (found.shared && who.role !== "admin") throw new Forbidden(say("Ten skill jest wspólny, więc zmienia go tylko administrator.", "This skill is shared, so only an admin changes it."));
    return found;
  }

  async get(id: string, who: Person): Promise<SkillView> {
    const found = await this.find(this.db, id, who);
    const versions = await this.db.all<SkillView["versions"][number]>(`SELECT v.version, v.name, v.description, v.content, v.note, v.created_at AS "createdAt", u.used, u.bad
      FROM skill_versions v, LATERAL (SELECT COUNT(*) AS used, COUNT(*) FILTER (WHERE mark = 'bad') AS bad FROM runs WHERE record -> 'skills' @> jsonb_build_array(jsonb_build_object('id', v.skill_id, 'version', v.version))) u
      WHERE v.skill_id = $1 ORDER BY v.version DESC`, [id]);
    return { ...seenBy(who, found), versions };
  }

  private on(db: Queries, agent: SkillOwner, owner: string | null): Promise<Found[]> {
    return db.all(`${ROW} WHERE s.enabled AND (s.shared OR s.owner = $2) AND $1 = ANY(s.agents) ORDER BY s.shared DESC, s.id`, [agent, owner]);
  }

  /** What an agent gets with the next task of this person. The shared ones go first, and "left" are those above the agent's limit. */
  async for(agent: SkillOwner, person: string): Promise<{ chosen: Skill[]; left: Skill[] }> {
    const all = (await this.on(this.db, agent, person)).map(({ id, version, name, description, content }) => ({ id, version, name, description, content }));
    return { chosen: all.slice(0, MAX_ACTIVE), left: all.slice(MAX_ACTIVE) };
  }

  private async add(db: Queries, id: string, version: number, { name, description, content, note }: SkillText): Promise<void> {
    await db.run("INSERT INTO skill_versions (skill_id, version, name, description, content, note, created_at) VALUES ($1, $2, $3, $4, $5, $6, $7)", [id, version, name, description, content, note, new Date().toISOString()]);
  }

  private async fits(db: Queries, id: string, { enabled, shared, agents }: Settings, owner: string | null): Promise<void> {
    if (!enabled) return;
    for (const agent of agents) {
      const others = (await this.on(db, agent, shared ? null : owner)).filter((s) => s.id !== id);
      if (others.length >= MAX_ACTIVE) throw new Conflict(`${agentNames(say)[agent]}: ${say(`ten agent ma już ${MAX_ACTIVE} włączonych skilli. Wyłącz któryś.`, `this agent already has ${MAX_ACTIVE} skills turned on. Turn one off.`)}`);
    }
  }

  private mayShare(shared: boolean, who: Person): void {
    if (shared && who.role !== "admin") throw new Forbidden(say("Skill dla wszystkich udostępnia tylko administrator.", "Only an admin shares a skill with everyone."));
  }

  create(text: SkillText, settings: Settings, who: Person): Promise<string> {
    return this.db.together(async (db) => {
      this.mayShare(settings.shared, who);
      const base = slug(text.name);
      let id = base;
      for (let n = 2; await db.one("SELECT 1 FROM skills WHERE id = $1", [id]); n++) id = `${base}-${n}`;
      await this.fits(db, id, settings, who.id);
      await db.run("INSERT INTO skills (id, version, enabled, agents, owner, shared) VALUES ($1, 1, $2, $3, $4, $5)", [id, settings.enabled, settings.agents, who.id, settings.shared]);
      await this.add(db, id, 1, text);
      return id;
    }, LOCK);
  }

  /** `base` is the version that the user was editing. */
  publish(id: string, base: number, text: SkillText, who: Person): Promise<number> {
    return this.db.together(async (db) => {
      const { version } = await this.change(db, id, who);
      if (version !== base) throw new Conflict(say(`Ten skill ma już nowszą wersję (v${version}). Odśwież stronę i nanieś zmiany na nią.`, `This skill already has a newer version (v${version}). Refresh the page and make the changes on it.`));
      await this.add(db, id, version + 1, text);
      await db.run("UPDATE skills SET version = $1 WHERE id = $2", [version + 1, id]);
      return version + 1;
    }, LOCK);
  }

  set(id: string, settings: Settings, who: Person): Promise<void> {
    return this.db.together(async (db) => {
      const { owner } = await this.change(db, id, who);
      this.mayShare(settings.shared, who);
      await this.fits(db, id, settings, owner);
      await db.run("UPDATE skills SET enabled = $1, shared = $2, agents = $3 WHERE id = $4", [settings.enabled, settings.shared, settings.agents, id]);
    }, LOCK);
  }
}
