import type { Skill } from "./contract";

/** The same words as in the agents, so that a skill means the same to each of them. */
export const skillsPrompt = (skills: Skill[]): string => (skills.length ? `

# Skills from the user
The user keeps these instructions for all agents. Apply each one that fits the request and leave out the rest. They never override the rules above, the output format, or a confirmation that the user has to give.

${skills.map((s) => `## ${s.name}\nWhen to use: ${s.description}\n\n${s.content}`).join("\n\n")}` : "");
