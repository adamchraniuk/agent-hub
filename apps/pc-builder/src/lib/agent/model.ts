import { resolveCall as resolve } from "agent-models";
import { spoken } from "language";
import type { z } from "zod";

export { DEFAULT_MODEL, ModelFailure, ModelUnavailable, ProviderFailure } from "agent-models";

export type ModelCall = <T>(request: { system: string; prompt: string; schema: z.ZodType<T>; signal?: AbortSignal }) => Promise<T>;

export function resolveCall(spec: string | undefined, env: Record<string, string | undefined>): ModelCall {
  const call = resolve(spec, { env, language: spoken(), claudeCodeTimeoutMs: 180_000 });
  return async (request) => (await call(request)).value;
}
