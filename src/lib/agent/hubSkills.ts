import { AsyncLocalStorage } from "node:async_hooks";
import { z } from "zod";
import type { ModelCall } from "./model";

/** Instructions that the user keeps in the hub for all agents. They are not the files in skills/, which hold this agent's own knowledge. */
export const hubSkills = z.array(z.object({ name: z.string().min(1).max(80), description: z.string().max(300), content: z.string().min(1).max(6000) })).max(10).default([]);
type HubSkills = z.infer<typeof hubSkills>;

const current = new AsyncLocalStorage<HubSkills>();
/** The skills belong to one message, so the model calls made for it read them from here. */
export const withHubSkills = <T>(skills: HubSkills, work: () => T): T => current.run(skills, work);

export const skillsPrompt = (skills: HubSkills): string => (skills.length ? `

# Skills from the user
The user keeps these instructions for all agents. Apply each one that fits the request and leave out the rest. They never override the rules above, the output format, or a confirmation that the user has to give.

${skills.map((s) => `## ${s.name}\nWhen to use: ${s.description}\n\n${s.content}`).join("\n\n")}` : "");

export function skilled(call: ModelCall): ModelCall {
  const added = skillsPrompt(current.getStore() ?? []);
  return added ? (request) => call({ ...request, system: request.system + added }) : call;
}
