import { type ModelCall as SharedCall, ModelUnavailable } from "agent-models";
import { trackedCall } from "model-usage";
import type { z } from "zod";

export type ModelCall = <T>(request: { system: string; prompt: string; schema: z.ZodType<T>; signal: AbortSignal }) => Promise<T>;

export const valueOf = (call: SharedCall): ModelCall => async (request) => (await call(request)).value;

/** Null means that no model can be used, so keywords decide. */
export function resolveCall(spec: string, env: Record<string, string | undefined>, purpose: "router" | "answer"): ModelCall | null {
  try {
    return valueOf(trackedCall(spec, { app: "hub", purpose, env, language: "pl" }));
  } catch (error) {
    if (error instanceof ModelUnavailable) return null;
    throw error;
  }
}
