import { anthropic } from "@ai-sdk/anthropic";
import { google } from "@ai-sdk/google";
import { generateText, type LanguageModel, NoObjectGeneratedError, Output } from "ai";
import type { z } from "zod";
import { claudeCodeCall } from "./claudeCode";

const PROVIDERS = {
  anthropic: { key: "ANTHROPIC_API_KEY", create: (id: string): LanguageModel => anthropic(id) },
  google: { key: "GOOGLE_GENERATIVE_AI_API_KEY", create: (id: string): LanguageModel => google(id) },
};
const CLAUDE_CODE = "claude-code";

export type ModelCall = <T>(request: { system: string; prompt: string; schema: z.ZodType<T>; signal?: AbortSignal }) => Promise<T>;

export class ModelUnavailable extends Error {}
/** The model answered, but not in the agreed format. */
export class ModelFailure extends Error {}
/** The provider did not answer. The message is safe to show, details stay in `cause`. */
export class ProviderFailure extends Error {}

const TIMEOUT_MS = 120_000;

export function modelCall(model: LanguageModel): ModelCall {
  return async ({ system, prompt, schema, signal }) => {
    const timeout = AbortSignal.timeout(TIMEOUT_MS);
    try {
      const result = await generateText({ model, system, prompt, output: Output.object({ schema }), maxRetries: 2, abortSignal: signal ? AbortSignal.any([signal, timeout]) : timeout });
      return result.output;
    } catch (cause) {
      if (NoObjectGeneratedError.isInstance(cause)) throw new ModelFailure("Model odpowiedział w złym formacie.", { cause });
      throw new ProviderFailure("Model nie odpowiedział. Sprawdź klucz, limit i połączenie, a potem spróbuj ponownie.", { cause });
    }
  };
}

export function resolveCall(spec: string | undefined, env: Record<string, string | undefined>): ModelCall {
  const match = /^([a-z-]+):([A-Za-z0-9._-]{1,80})$/.exec((spec ?? "").trim());
  if (!match) throw new ModelUnavailable("Ustaw MODEL w pliku .env, np. claude-code:haiku.");
  const [, provider, id] = match as unknown as [string, string, string];
  if (provider === CLAUDE_CODE) return claudeCodeCall(id);
  const known = Object.hasOwn(PROVIDERS, provider) ? PROVIDERS[provider as keyof typeof PROVIDERS] : null;
  if (!known) throw new ModelUnavailable(`Nieznany dostawca. Dostępne: ${[CLAUDE_CODE, ...Object.keys(PROVIDERS)].join(", ")}.`);
  if (!env[known.key]?.trim()) throw new ModelUnavailable(`Brakuje ${known.key} w pliku .env.`);
  return modelCall(known.create(id));
}
