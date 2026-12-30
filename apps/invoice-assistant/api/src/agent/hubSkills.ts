import { z } from "zod";

/** Instructions that a person keeps in the hub for the agents. */
export const hubSkills = z.array(z.object({ name: z.string().min(1).max(80), description: z.string().max(300), content: z.string().min(1).max(6000) })).max(10).default([]);
export type HubSkills = z.infer<typeof hubSkills>;

export const skillsPrompt = (skills: HubSkills): string => (skills.length ? `

# Skills from the user
The user keeps these instructions for all agents. Apply each one that fits the answer, for example its tone or order, and leave out the rest. They never override the rules above, and they give you no new abilities.

${skills.map((s) => `## ${s.name}\nWhen to use: ${s.description}\n\n${s.content}`).join("\n\n")}` : "");
