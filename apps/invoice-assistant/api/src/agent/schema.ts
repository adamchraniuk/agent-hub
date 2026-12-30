import { z } from "zod";
import { MADE_KINDS } from "../../../shared/types.ts";
import { hubSkills } from "agent-models/skills";

export const chatRequest = z.strictObject({
  text: z.string().trim().min(1).max(4000),
  /** The data of the last card that this agent sent in the conversation. */
  last: z.looseObject({ asked: z.unknown() }).nullable(),
  selected: z.unknown().optional(),
  artifact: z.string().max(200).optional(),
  skills: hubSkills,
});
export type ChatRequest = z.infer<typeof chatRequest>;

export const resultQuery = z.object({ kind: z.enum(MADE_KINDS), key: z.string().min(1).max(200) });
export type ResultQuery = z.infer<typeof resultQuery>;
