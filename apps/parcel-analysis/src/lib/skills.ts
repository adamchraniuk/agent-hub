import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { type SkillRules, skillRules } from "./rules/skillRules";

export interface Skill {
  id: string;
  title: string;
  description: string;
  variants: { name: string; priority: string }[];
  /** For the screen only. The model and saved projects use the names above. */
  english: { title: string; description: string; variants: string[] };
  guidance: string;
  rules: SkillRules;
}

const ROOT = join(process.cwd(), "skills");

export function parseSkill(id: string, markdown: string, rulesJson: string): Skill {
  const match = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(markdown);
  if (!match) throw new Error(`${id}/SKILL.md has no front matter`);
  const meta = Object.fromEntries(match[1]!.split("\n").map((line) => [line.slice(0, line.indexOf(":")).trim(), line.slice(line.indexOf(":") + 1).trim()]));
  const variants = [meta.variant_1, meta.variant_2].map((v) => {
    const [name, priority] = (v ?? "").split("|").map((s) => s.trim());
    if (!name || !priority) throw new Error(`${id}/SKILL.md needs variant_1 and variant_2 as "name | priority"`);
    return { name, priority };
  });
  if (!meta.title || !meta.description) throw new Error(`${id}/SKILL.md needs a title and a description`);
  const rules = skillRules.safeParse(JSON.parse(rulesJson));
  if (!rules.success) throw new Error(`${id}/rules.json: ${rules.error.issues.map((i) => `${i.path.join(".")} ${i.message}`).join("; ")}`);
  const english = { title: meta.title_en || meta.title, description: meta.description_en || meta.description, variants: variants.map((v, i) => meta[`variant_${i + 1}_en`] || v.name) };
  return { id, title: meta.title, description: meta.description, variants, english, guidance: match[2]!.trim(), rules: rules.data };
}

export async function loadSkills(): Promise<Skill[]> {
  const folders = (await readdir(ROOT, { withFileTypes: true })).filter((d) => d.isDirectory()).map((d) => d.name).sort();
  return Promise.all(folders.map(async (id) =>
    parseSkill(id, await readFile(join(ROOT, id, "SKILL.md"), "utf8"), await readFile(join(ROOT, id, "rules.json"), "utf8")),
  ));
}
