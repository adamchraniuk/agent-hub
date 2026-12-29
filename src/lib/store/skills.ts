import type { DatabaseSync } from "node:sqlite";
import { z } from "zod";
import { AGENT_IDS, AGENT_NAMES, type Skill, type SkillOwner, type SkillRow, type SkillView } from "../contract";
import { Conflict, NotFound } from "../respond";

/** The agents accept no more than this with one message. */
export const MAX_ACTIVE = 10;
export const MAX_CONTENT = 6000;

const field = (name: string, max: number) => z.string().trim().min(1, `${name}: to pole jest puste.`).max(max, `${name}: najwyżej ${max} znaków.`);
export const skillText = z.strictObject({
  name: field("Nazwa", 80),
  description: field("Kiedy używać", 300),
  content: field("Treść", MAX_CONTENT),
  note: z.string().trim().max(200, "Co się zmieniło: najwyżej 200 znaków.").default(""),
});
export type SkillText = z.infer<typeof skillText>;
export const skillSettings = z.strictObject({ enabled: z.boolean(), agents: z.array(z.enum([...AGENT_IDS, "hub"])).transform((all) => [...new Set(all)]) });
type Settings = z.infer<typeof skillSettings>;

const slug = (name: string) => name.toLowerCase().replaceAll("ł", "l").normalize("NFKD").replace(/\p{M}/gu, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "skill";

const ROW = `SELECT s.id, s.version, s.enabled, s.agents_json AS agents, v.name, v.description, v.content, v.created_at AS updatedAt FROM skills s JOIN skill_versions v ON v.skill_id = s.id AND v.version = s.version`;
const row = (found: Record<string, unknown>): SkillRow & { content: string } => ({ ...(found as unknown as SkillRow & { content: string }), enabled: !!found.enabled, agents: JSON.parse(found.agents as string) as SkillOwner[] });

/** The user's instructions for agents. A saved version never changes: every edit, also going back, adds a new one. */
export class SkillStore {
  constructor(private readonly db: DatabaseSync, private readonly atomic: <T>(work: () => T) => T) {}

  list(): SkillRow[] {
    return this.db.prepare(`${ROW} ORDER BY v.name`).all().map((found) => { const { content: _, ...rest } = row(found); return rest; });
  }

  private find(id: string) {
    const found = this.db.prepare(`${ROW} WHERE s.id = ?`).get(id);
    if (!found) throw new NotFound("Nie ma takiego skilla.");
    return row(found);
  }

  get(id: string): SkillView {
    const versions = this.db.prepare(`SELECT version, name, description, content, note, created_at AS createdAt,
        (SELECT COUNT(*) FROM runs, json_each(runs.record_json, '$.skills') u WHERE u.value ->> '$.id' = v.skill_id AND u.value ->> '$.version' = v.version) AS used,
        (SELECT COUNT(*) FROM runs, json_each(runs.record_json, '$.skills') u WHERE runs.mark = 'bad' AND u.value ->> '$.id' = v.skill_id AND u.value ->> '$.version' = v.version) AS bad
      FROM skill_versions v WHERE skill_id = ? ORDER BY version DESC`).all(id) as unknown as SkillView["versions"];
    return { ...this.find(id), versions };
  }

  /** What an agent gets with its next task. */
  for(agent: SkillOwner): Skill[] {
    return this.db.prepare(`${ROW} WHERE s.enabled = 1 AND EXISTS (SELECT 1 FROM json_each(s.agents_json) WHERE value = ?) ORDER BY s.id`).all(agent)
      .map(row).map(({ id, version, name, description, content }) => ({ id, version, name, description, content }));
  }

  private add(id: string, version: number, { name, description, content, note }: SkillText): void {
    this.db.prepare("INSERT INTO skill_versions (skill_id, version, name, description, content, note, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)").run(id, version, name, description, content, note, new Date().toISOString());
  }

  private fits(id: string, { enabled, agents }: Settings): void {
    if (!enabled) return;
    const full = agents.find((agent) => this.for(agent).filter((s) => s.id !== id).length >= MAX_ACTIVE);
    if (full) throw new Conflict(`${AGENT_NAMES[full]}: ten agent ma już ${MAX_ACTIVE} włączonych skilli. Wyłącz któryś.`);
  }

  create(text: SkillText, settings: Settings): string {
    return this.atomic(() => {
      const base = slug(text.name);
      let id = base;
      for (let n = 2; this.db.prepare("SELECT 1 FROM skills WHERE id = ?").get(id); n++) id = `${base}-${n}`;
      this.fits(id, settings);
      this.db.prepare("INSERT INTO skills (id, version, enabled, agents_json) VALUES (?, 1, ?, ?)").run(id, Number(settings.enabled), JSON.stringify(settings.agents));
      this.add(id, 1, text);
      return id;
    });
  }

  /** `base` is the version that the user was editing. */
  publish(id: string, base: number, text: SkillText): number {
    return this.atomic(() => {
      const { version } = this.find(id);
      if (version !== base) throw new Conflict(`Ten skill ma już nowszą wersję (v${version}). Odśwież stronę i nanieś zmiany na nią.`);
      this.add(id, version + 1, text);
      this.db.prepare("UPDATE skills SET version = ? WHERE id = ?").run(version + 1, id);
      return version + 1;
    });
  }

  set(id: string, settings: Settings): void {
    this.atomic(() => {
      this.find(id);
      this.fits(id, settings);
      this.db.prepare("UPDATE skills SET enabled = ?, agents_json = ? WHERE id = ?").run(Number(settings.enabled), JSON.stringify(settings.agents), id);
    });
  }
}
