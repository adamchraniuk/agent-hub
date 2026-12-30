import { z } from "zod";
import { MADE_KINDS, TAKES } from "../../../shared/types.ts";
import { hubSkills } from "agent-models/skills";

export const chatRequest = z.strictObject({
  /** May be empty next to files. */
  text: z.string().trim().max(4000),
  files: z.array(z.strictObject({ id: z.string().min(1).max(200), name: z.string().min(1).max(255) })).max(TAKES.atOnce).default([]),
  /** The data of the last card that this agent sent in the conversation. */
  last: z.looseObject({ asked: z.unknown() }).nullable(),
  selected: z.unknown().optional(),
  artifact: z.string().max(200).optional(),
  skills: hubSkills,
}).refine(({ text, files }) => text || files.length);
export type ChatRequest = z.infer<typeof chatRequest>;

export const resultQuery = z.object({ kind: z.enum(MADE_KINDS), key: z.string().min(1).max(200) });
export type ResultQuery = z.infer<typeof resultQuery>;
