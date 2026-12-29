import { say } from "language";
import { z } from "zod";
import { type AgentMessage, skillsSchema } from "../agent/agent.ts";

// About 150,000 tokens. The client sends the tool results back, so without a limit it could fill the model's context with them.
const MAX_HISTORY_CHARS = 500_000;

export const chatBody = z.object({
  id: z.string().min(1).optional(),
  messages: z.array(z.looseObject({ role: z.string(), parts: z.array(z.unknown()) })).min(1),
  skills: skillsSchema.optional(),
}).refine(({ messages }) => JSON.stringify(messages).length <= MAX_HISTORY_CHARS, {
  error: () => say("Ta rozmowa jest za długa. Zacznij nową.", "This chat is too long. Start a new chat."),
});

// Only the shape that the limits rely on is checked; the AI SDK reads the rest.
export type ChatBody = Omit<z.infer<typeof chatBody>, "messages"> & { messages: AgentMessage[] };
