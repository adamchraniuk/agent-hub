import { type ModelCall as SharedCall, ModelFailure, ModelUnavailable, resolveCall as resolve } from "agent-models";
import type { z } from "zod";
import type { ModelUsage } from "../contract";

export type ModelCall = <T>(request: { system: string; prompt: string; schema: z.ZodType<T>; signal: AbortSignal; used?: (usage: ModelUsage) => void }) => Promise<T>;

/** Reports what the model used also when its answer does not fit. */
export const reporting = (call: SharedCall, model: string): ModelCall => async ({ used, ...request }) => {
  try {
    const { value, usage } = await call(request);
    used?.({ model, ...usage });
    return value;
  } catch (error) {
    if (error instanceof ModelFailure) used?.({ model, ...error.usage });
    throw error;
  }
};

/** Null means that no model can be used, so keywords decide. */
export function resolveCall(spec: string, env: Record<string, string | undefined>): ModelCall | null {
  try {
    return reporting(resolve(spec, { env, language: "pl" }), spec);
  } catch (error) {
    if (error instanceof ModelUnavailable) return null;
    throw error;
  }
}
