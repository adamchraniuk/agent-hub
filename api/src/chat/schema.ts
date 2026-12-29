import { z } from "zod";
import { type AgentMessage, skillsSchema } from "../agent/agent.ts";

export const chatBody = z.object({
  id: z.string().min(1).optional(),
  messages: z.array(z.looseObject({ role: z.string(), parts: z.array(z.unknown()) })).min(1),
  skills: skillsSchema.optional(),
});

// Only the shape that the limits rely on is checked; the AI SDK reads the rest.
export type ChatBody = Omit<z.infer<typeof chatBody>, "messages"> & { messages: AgentMessage[] };
