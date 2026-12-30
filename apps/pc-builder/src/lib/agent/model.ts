import { spoken } from "language";
import { trackedCall } from "model-usage";
import type { z } from "zod";

export { DEFAULT_MODEL, ModelFailure, ModelUnavailable, ProviderFailure } from "agent-models";

export type ModelCall = <T>(request: { system: string; prompt: string; schema: z.ZodType<T>; signal?: AbortSignal }) => Promise<T>;

/** What the model is asked for, as the hub shows it in its costs. */
export type Purpose = "needs" | "command" | "build" | "revise";

export function resolveCall(spec: string, env: Record<string, string | undefined>, purpose?: Purpose): ModelCall {
  const call = trackedCall(spec, { app: "pc-builder", purpose, env, language: spoken(), claudeCodeTimeoutMs: 180_000 });
  return async (request) => (await call(request)).value;
}
