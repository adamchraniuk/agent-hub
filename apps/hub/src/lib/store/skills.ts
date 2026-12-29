import type { DatabaseSync } from "node:sqlite";
import type { Identity } from "auth-client";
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

const ROW = `SELECT s.id, s.version, s.enabled, s.agents_json AS agents, s.shared, s.owner, v.name, v.description, v.content, v.created_at AS updatedAt FROM skills s JOIN skill_versions v ON v.skill_id = s.id AND v.version = s.version`;
type Found = Omit<SkillRow, "mine"> & { content: string; owner: string | null };
const row = (found: Record<string, unknown>): Found => ({ ...(found as unknown as Found), enabled: !!found.enabled, shared: !!found.shared, agents: JSON.parse(found.agents as string) as SkillOwner[] });
const seenBy = (who: Person, { owner, ...skill }: Found) => ({ ...skill, mine: owner === who.id });

/**
 * The instructions that people write for the agents. A saved version never changes: every edit, also going back, adds a new one.
 * A skill works only in its writer's conversations until an admin shares it. From then on only admins change it, because it speaks to everyone's agents.
 */
export class SkillStore {
  constructor(private readonly db: DatabaseSync, private readonly atomic: <T>(work: () => T) => T) {}

  list(who: Person): SkillRow[] {
    return this.db.prepare(`${ROW} WHERE ?1 OR s.owner = ?2 ORDER BY v.name`).all(Number(who.role === "admin"), who.id).map((found) => { const { content: _, ...rest } = seenBy(who, row(found)); return rest; });
  }

  /** Somebody else's skill looks like one that does not exist. */
  private find(id: string, who: Person): Found {
    const found = this.db.prepare(`${ROW} WHERE s.id = ?1 AND (?2 OR s.owner = ?3)`).get(id, Number(who.role === "admin"), who.id);
    if (!found) throw new NotFound(say("Nie ma takiego skilla.", "There is no such skill."));
    return row(found);
  }

  private change(id: string, who: Person): Found {
    const found = this.find(id, who);
    if (found.shared && who.role !== "admin") throw new Forbidden(say("Ten skill jest wspólny, więc zmienia go tylko administrator.", "This skill is shared, so only an admin changes it."));
    return found;
  }

  get(id: string, who: Person): SkillView {
    const found = this.find(id, who);
    const versions = this.db.prepare(`SELECT version, name, description, content, note, created_at AS createdAt,
        (SELECT COUNT(*) FROM runs, json_each(runs.record_json, '$.skills') u WHERE u.value ->> '$.id' = v.skill_id AND u.value ->> '$.version' = v.version) AS used,
        (SELECT COUNT(*) FROM runs, json_each(runs.record_json, '$.skills') u WHERE runs.mark = 'bad' AND u.value ->> '$.id' = v.skill_id AND u.value ->> '$.version' = v.version) AS bad
      FROM skill_versions v WHERE skill_id = ? ORDER BY version DESC`).all(id) as unknown as SkillView["versions"];
    return { ...seenBy(who, found), versions };
  }

  private on(agent: SkillOwner, owner: string | null): Found[] {
    return this.db.prepare(`${ROW} WHERE s.enabled = 1 AND (s.shared = 1 OR s.owner = ?2) AND EXISTS (SELECT 1 FROM json_each(s.agents_json) WHERE value = ?1) ORDER BY s.shared DESC, s.id`).all(agent, owner).map(row);
  }

  /** What an agent gets with the next task of this person. The shared ones go first, and "left" are those above the agent's limit. */
  for(agent: SkillOwner, person: string): { chosen: Skill[]; left: Skill[] } {
    const all = this.on(agent, person).map(({ id, version, name, description, content }) => ({ id, version, name, description, content }));
    return { chosen: all.slice(0, MAX_ACTIVE), left: all.slice(MAX_ACTIVE) };
  }

  private add(id: string, version: number, { name, description, content, note }: SkillText): void {
    this.db.prepare("INSERT INTO skill_versions (skill_id, version, name, description, content, note, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)").run(id, version, name, description, content, note, new Date().toISOString());
  }

  private fits(id: string, { enabled, shared, agents }: Settings, owner: string | null): void {
    if (!enabled) return;
    const full = agents.find((agent) => this.on(agent, shared ? null : owner).filter((s) => s.id !== id).length >= MAX_ACTIVE);
    if (full) throw new Conflict(`${agentNames(say)[full]}: ${say(`ten agent ma już ${MAX_ACTIVE} włączonych skilli. Wyłącz któryś.`, `this agent already has ${MAX_ACTIVE} skills turned on. Turn one off.`)}`);
  }

  private mayShare(shared: boolean, who: Person): void {
    if (shared && who.role !== "admin") throw new Forbidden(say("Skill dla wszystkich udostępnia tylko administrator.", "Only an admin shares a skill with everyone."));
  }

  create(text: SkillText, settings: Settings, who: Person): string {
    return this.atomic(() => {
      this.mayShare(settings.shared, who);
      const base = slug(text.name);
      let id = base;
      for (let n = 2; this.db.prepare("SELECT 1 FROM skills WHERE id = ?").get(id); n++) id = `${base}-${n}`;
      this.fits(id, settings, who.id);
      this.db.prepare("INSERT INTO skills (id, version, enabled, agents_json, owner, shared) VALUES (?, 1, ?, ?, ?, ?)").run(id, Number(settings.enabled), JSON.stringify(settings.agents), who.id, Number(settings.shared));
      this.add(id, 1, text);
      return id;
    });
  }

  /** `base` is the version that the user was editing. */
  publish(id: string, base: number, text: SkillText, who: Person): number {
    return this.atomic(() => {
      const { version } = this.change(id, who);
      if (version !== base) throw new Conflict(say(`Ten skill ma już nowszą wersję (v${version}). Odśwież stronę i nanieś zmiany na nią.`, `This skill already has a newer version (v${version}). Refresh the page and make the changes on it.`));
      this.add(id, version + 1, text);
      this.db.prepare("UPDATE skills SET version = ? WHERE id = ?").run(version + 1, id);
      return version + 1;
    });
  }

  set(id: string, settings: Settings, who: Person): void {
    this.atomic(() => {
      const { owner } = this.change(id, who);
      this.mayShare(settings.shared, who);
      this.fits(id, settings, owner);
      this.db.prepare("UPDATE skills SET enabled = ?, shared = ?, agents_json = ? WHERE id = ?").run(Number(settings.enabled), Number(settings.shared), JSON.stringify(settings.agents), id);
    });
  }
}
