import { anthropic } from "@ai-sdk/anthropic";
import { generateText, Output } from "ai";
import type { z } from "zod";
import { claudeCodeCall } from "./claudeCode";

export type ModelCall = <T>(request: { system: string; prompt: string; schema: z.ZodType<T>; signal: AbortSignal }) => Promise<T>;

/** Null means that no model can be used, so keywords decide. */
export function resolveCall(spec: string, env: Record<string, string | undefined>): ModelCall | null {
  const [provider, id] = spec.split(":");
  if (!id) return null;
  if (provider === "claude-code") return claudeCodeCall(id);
  if (provider !== "anthropic" || !env.ANTHROPIC_API_KEY?.trim()) return null;
  return async ({ system, prompt, schema, signal }) =>
    (await generateText({ model: anthropic(id), system, prompt, output: Output.object({ schema }), maxRetries: 1, abortSignal: signal })).output;
}
