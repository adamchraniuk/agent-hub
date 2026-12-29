import { z } from "zod";
import { ELEMENT_KINDS } from "../types";

const kind = z.enum(ELEMENT_KINDS);

/** Company standards that the checker knows. A skill combines them in `rules.json`. */
export const companyRule = z.discriminatedUnion("type", [
  z.object({ type: z.literal("required"), kinds: z.array(kind).min(1) }),
  z.object({ type: z.literal("count"), kind, min: z.number().int().optional(), max: z.number().int().optional() }),
  z.object({ type: z.literal("size"), kind, minWidth: z.number().optional(), maxWidth: z.number().optional(), minDepth: z.number().optional(), maxDepth: z.number().optional() }),
  z.object({ type: z.literal("footprint"), min: z.number(), max: z.number() }),
  z.object({ type: z.literal("storeys"), min: z.number().int(), max: z.number().int() }),
  z.object({ type: z.literal("dwellings"), min: z.number().int(), max: z.number().int() }),
  z.object({ type: z.literal("parking-space"), width: z.number(), depth: z.number() }),
  z.object({ type: z.literal("min-distance"), from: kind, to: kind, value: z.number() }),
  z.object({ type: z.literal("max-distance"), from: kind, to: kind, value: z.number() }),
]);

export const skillRules = z.object({
  use: z.enum(["single-family", "service", "garden"]),
  /** Usable floor area as a part of gross floor area, for counting parking spaces. */
  usableAreaFactor: z.number().min(0.4).max(1).default(1),
  /** Zone symbols that allow this building, matched against the start of the symbol without its number. "*" stands for every zone. */
  zones: z.array(z.string()).min(1),
  /** Word stems that name this form of building in a resolution, lower case, without spaces and hyphens. */
  forms: z.array(z.string()).min(1).optional(),
  rules: z.array(companyRule),
});

export type SkillRules = z.infer<typeof skillRules>;
export type CompanyRule = z.infer<typeof companyRule>;
