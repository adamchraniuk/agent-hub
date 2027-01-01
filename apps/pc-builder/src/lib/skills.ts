import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";
import { type Use, USES } from "./types";

const grade = z.number().int().min(1).max(5);
export const minimumsSchema = z.strictObject({
  cpu: grade,
  gpu: z.strictObject({ "1080p": grade.nullable(), "1440p": grade.nullable(), "4k": grade.nullable() }),
  ramGb: z.number().positive(),
  storageGb: z.number().positive(),
});
export type Minimums = z.infer<typeof minimumsSchema>;
/** For a trial of another budget: what is enough for this use, so that more would be wasted, and what to give up last. */
export const worthSchema = z.strictObject({
  enough: minimumsSchema,
  /** For one grade, or for twice the memory or disk. */
  points: z.strictObject({ cpu: z.number().nonnegative(), gpu: z.number().nonnegative(), ram: z.number().nonnegative(), storage: z.number().nonnegative() }),
  /** A processor of a higher grade than the card is not worth more. */
  cpuUpToCard: z.boolean(),
});
export type Worth = z.infer<typeof worthSchema>;

export interface Skill {
  id: Use;
  title: string;
  guidance: string;
  minimums: Minimums;
  worth: Worth;
}

const ROOT = join(process.cwd(), "skills");

export async function loadSkills(): Promise<Skill[]> {
  const found = (await readdir(ROOT, { withFileTypes: true })).filter((d) => d.isDirectory()).map((d) => d.name);
  return Promise.all(USES.map(async (id) => {
    if (!found.includes(id)) throw new Error(`skills/${id} is missing`);
    const [title, ...rest] = (await readFile(join(ROOT, id, "SKILL.md"), "utf8")).split("\n");
    const json = async (file: string): Promise<unknown> => JSON.parse(await readFile(join(ROOT, id, file), "utf8"));
    return { id, title: title!.replace(/^#\s*/, ""), guidance: rest.join("\n").trim(), minimums: minimumsSchema.parse(await json("minimums.json")), worth: worthSchema.parse(await json("worth.json")) };
  }));
}
