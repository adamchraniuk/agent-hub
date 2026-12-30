import { createNoLookup } from "../agent/noLookup.ts";
import { gitState, hashText, stableJson } from "evals/server";
import { z } from "zod";
import { systemPrompt } from "../agent/prompt.ts";
import { createTools } from "../agent/tools.ts";
import { createDeps, DEFAULT_TODAY } from "../scenarios/world.ts";
import type { RunMeta } from "./runMetaTypes.ts";

export { gitState } from "evals/server";
export type { RunMeta } from "./runMetaTypes.ts";

// Any fixed date works; the prompt states today's date, which must not count as a change.
const PROMPT_DATE = new Date("2000-01-01T09:00:00Z");

export function promptHash(render: (today: Date) => string = systemPrompt): string {
  return hashText(render(PROMPT_DATE));
}

type ToolLike = { description?: string; inputSchema: unknown };

export function toolsHash(
  tools: Record<string, ToolLike> = {
    ...createTools(createDeps(DEFAULT_TODAY), undefined, PROMPT_DATE),
    noLookup: createNoLookup(createDeps(DEFAULT_TODAY).inventory),
  } as unknown as Record<string, ToolLike>,
): string {
  const described = Object.entries(tools)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([name, tool]) => ({ name, description: tool.description ?? "", input: z.toJSONSchema(tool.inputSchema as z.ZodType) }));
  return hashText(stableJson(described));
}

let cached: { promptHash: string; toolsHash: string } | undefined;

/** Metadata for one run or batch; the hashes are computed once per process, since prompt and tools do not change while it runs. */
export function buildRunMeta(model: string, options: { now?: Date; git?: RunMeta["git"] } = {}): RunMeta {
  cached ??= { promptHash: promptHash(), toolsHash: toolsHash() };
  return {
    git: options.git ?? gitState(),
    promptHash: cached.promptHash,
    toolsHash: cached.toolsHash,
    model,
    startedAt: (options.now ?? new Date()).toISOString(),
  };
}
