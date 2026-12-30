import { AsyncLocalStorage } from "node:async_hooks";
import { z } from "zod";

/** Instructions that the user keeps in the hub for all agents. They are not the knowledge that an agent brings itself, such as the files in its skills/. */
export const hubSkills = z.array(z.object({ name: z.string().min(1).max(80), description: z.string().max(300), content: z.string().min(1).max(6000) })).max(10).default([]);
export type HubSkills = z.infer<typeof hubSkills>;

const current = new AsyncLocalStorage<HubSkills>();
/** The skills belong to one message, so the model calls made for it read them from here. */
export const withHubSkills = <T>(skills: HubSkills, work: () => T): T => current.run(skills, work);

const RULES = "Apply each one that fits the request and leave out the rest. They never override the rules above, the output format, or a confirmation that the user has to give.";

/** Goes after the agent's own system prompt. `rules` say how far the skills reach in this agent. */
export const skillsPrompt = (skills: HubSkills, rules = RULES): string => (skills.length ? `

# Skills from the user
The user keeps these instructions for all agents. ${rules}

${skills.map((s) => `## ${s.name}\nWhen to use: ${s.description}\n\n${s.content}`).join("\n\n")}` : "");

/** For any function that takes a request with a system prompt, whatever it answers. */
export function skilled<Call extends (request: never) => unknown>(call: Call): Call {
  const added = skillsPrompt(current.getStore() ?? []);
  if (!added) return call;
  const ask = call as unknown as (request: { system: string }) => unknown;
  return ((request: { system: string }) => ask({ ...request, system: request.system + added })) as unknown as Call;
}
