import { z } from "zod";
import { hubSkills } from "./hubSkills.ts";

export const chatRequest = z.strictObject({
  text: z.string().trim().min(1).max(4000),
  /** The data of the last card that this agent sent in the conversation. */
  last: z.looseObject({ asked: z.unknown() }).nullable(),
  selected: z.unknown().optional(),
  artifact: z.string().max(200).optional(),
  skills: hubSkills,
});
export type ChatRequest = z.infer<typeof chatRequest>;
