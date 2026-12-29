import { createNoLookup } from "../agent/noLookup.ts";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { systemPrompt } from "../agent/prompt.ts";
import { createTools } from "../agent/tools.ts";
import { createDeps, DEFAULT_TODAY } from "../scenarios/world.ts";
import type { RunMeta } from "./runMetaTypes.ts";

export type { RunMeta } from "./runMetaTypes.ts";

const REPO_ROOT = fileURLToPath(new URL("../../..", import.meta.url));
// Any fixed date works; the prompt states today's date, which must not count as a change.
const PROMPT_DATE = new Date("2000-01-01T09:00:00Z");

/** First 12 hex characters of SHA-256: short enough to read in a report, long enough not to collide here. */
export function hashText(text: string): string {
  return createHash("sha256").update(text).digest("hex").slice(0, 12);
}

/** Keys sorted at every level, so the same value always serialises (and hashes) the same. */
export function stableJson(value: unknown): string {
  const sort = (item: unknown): unknown => {
    if (Array.isArray(item)) return item.map(sort);
    if (item && typeof item === "object") {
      return Object.fromEntries(
        Object.entries(item as Record<string, unknown>)
          .filter(([, entry]) => entry !== undefined)
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([key, entry]) => [key, sort(entry)]),
      );
    }
    return item;
  };
  return JSON.stringify(sort(value));
}

export type Exec = (command: string[]) => { ok: boolean; stdout: string };

const exec: Exec = (command) => {
  try {
    const result = Bun.spawnSync(command, { cwd: REPO_ROOT, stdout: "pipe", stderr: "ignore" });
    return { ok: result.exitCode === 0, stdout: result.stdout.toString() };
  } catch {
    return { ok: false, stdout: "" };
  }
};

/** The checked-out commit and whether the working tree has changes; nulls outside a git checkout. */
export function gitState(run: Exec = exec): RunMeta["git"] {
  const head = run(["git", "rev-parse", "HEAD"]);
  if (!head.ok) return { commit: null, dirty: null };
  const status = run(["git", "status", "--porcelain"]);
  return { commit: head.stdout.trim().slice(0, 12), dirty: status.ok ? status.stdout.trim().length > 0 : null };
}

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
