import { anthropic } from "@ai-sdk/anthropic";
import { google } from "@ai-sdk/google";
import { generateText, type LanguageModel, NoObjectGeneratedError, Output } from "ai";
import type { z } from "zod";
import { claudeCodeCall } from "./claudeCode";

const PROVIDERS = {
  google: { key: "GOOGLE_GENERATIVE_AI_API_KEY", create: (id: string): LanguageModel => google(id) },
  anthropic: { key: "ANTHROPIC_API_KEY", create: (id: string): LanguageModel => anthropic(id) },
};

const CLAUDE_CODE = "claude-code";

export class ModelUnavailable extends Error {}

export type ModelCall = <T>(request: { system: string; prompt: string; schema: z.ZodType<T>; photo?: Uint8Array; signal?: AbortSignal }) => Promise<{ value: T; usage: Usage }>;

export interface Usage {
  input: number;
  output: number;
}

export const addUsage = (a: Usage, b: Usage): Usage => ({ input: a.input + b.input, output: a.output + b.output });

export function resolveModel(spec: string | undefined, env: Record<string, string | undefined>): LanguageModel {
  const [provider, ...rest] = (spec ?? "").trim().split(":");
  const id = rest.join(":");
  if (!provider || !id) throw new ModelUnavailable("Ustaw MODEL w pliku .env, np. google:gemini-4-neon.");
  const known = PROVIDERS[provider as keyof typeof PROVIDERS];
  if (!known) throw new ModelUnavailable(`Nieznany dostawca „${provider}”. Dostępne: ${[...Object.keys(PROVIDERS), CLAUDE_CODE].join(", ")}.`);
  if (!env[known.key]?.trim()) throw new ModelUnavailable(`Brakuje ${known.key} w pliku .env.`);
  return known.create(id);
}

export class ModelFailure extends Error {
  constructor(message: string, readonly usage: Usage) {
    super(message);
  }
}

/** The provider did not answer, for example a timeout or an overload. */
export class ProviderFailure extends Error {}

const TIMEOUT_MS = 120_000;

export function modelCall(model: LanguageModel): ModelCall {
  return async ({ system, prompt, schema, photo, signal }) => {
    try {
      const result = await generateText({
        model, system, output: Output.object({ schema }), maxRetries: 2,
        messages: [{ role: "user", content: [...(photo ? [{ type: "file" as const, mediaType: "image/jpeg", data: photo }] : []), { type: "text", text: prompt }] }],
        abortSignal: signal ? AbortSignal.any([signal, AbortSignal.timeout(TIMEOUT_MS)]) : AbortSignal.timeout(TIMEOUT_MS),
      });
      return { value: result.output, usage: { input: result.usage.inputTokens ?? 0, output: result.usage.outputTokens ?? 0 } };
    } catch (error) {
      if (NoObjectGeneratedError.isInstance(error))
        throw new ModelFailure("Model zwrócił odpowiedź w złym formacie.", { input: error.usage?.inputTokens ?? 0, output: error.usage?.outputTokens ?? 0 });
      throw new ProviderFailure(error instanceof Error ? error.message : String(error), { cause: error });
    }
  };
}

export function resolveCall(spec: string | undefined, env: Record<string, string | undefined>): ModelCall {
  const [provider, id] = (spec ?? "").trim().split(":");
  return provider === CLAUDE_CODE && id ? claudeCodeCall(id) : modelCall(resolveModel(spec, env));
}
