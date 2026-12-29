import { DEFAULT_MODEL, ModelUnavailable, resolveModel as resolve } from "agent-models";
import type { LanguageModel } from "ai";

export type ResolvedModel =
  | { ok: true; model: LanguageModel; spec: string }
  | { ok: false; reason: string };

export function resolveModel(setting: string | undefined, variable: string, env: Record<string, string | undefined>): ResolvedModel {
  const spec = setting?.trim() || DEFAULT_MODEL;
  try {
    return { ok: true, model: resolve(spec, { env, variable, claudeCodeTimeoutMs: 120_000 }), spec };
  } catch (error) {
    if (error instanceof ModelUnavailable) return { ok: false, reason: error.message };
    throw error;
  }
}
