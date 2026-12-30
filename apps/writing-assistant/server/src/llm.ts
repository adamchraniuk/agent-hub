import { DEFAULT_MODEL, ModelUnavailable, resolveModel as resolve } from "agent-models";
import type { LanguageModel } from "ai";
import type { Both, Language } from "language";
import { tracked } from "model-usage";

export type ResolvedModel =
  | { ok: true; model: LanguageModel; spec: string }
  | { ok: false; reason: Both };

export function resolveModel(setting: string | undefined, variable: string, env: Record<string, string | undefined>): ResolvedModel {
  const spec = setting?.trim() || DEFAULT_MODEL;
  const attempt = (language: Language) => {
    try {
      return resolve(spec, { env, variable, language, claudeCodeTimeoutMs: 120_000 });
    } catch (error) {
      if (error instanceof ModelUnavailable) return error;
      throw error;
    }
  };
  const model = attempt("en");
  if (!(model instanceof ModelUnavailable)) return { ok: true, model: tracked(model, { app: "writing", model: spec }), spec };
  return { ok: false, reason: { pl: (attempt("pl") as ModelUnavailable).message, en: model.message } };
}
