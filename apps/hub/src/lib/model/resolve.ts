import { ModelUnavailable, resolveCall as resolve } from "agent-models";
import type { z } from "zod";

export type ModelCall = <T>(request: { system: string; prompt: string; schema: z.ZodType<T>; signal: AbortSignal }) => Promise<T>;

/** Null means that no model can be used, so keywords decide. */
export function resolveCall(spec: string, env: Record<string, string | undefined>): ModelCall | null {
  try {
    const call = resolve(spec, { env, language: "pl" });
    return async (request) => (await call(request)).value;
  } catch (error) {
    if (error instanceof ModelUnavailable) return null;
    throw error;
  }
}
