import { generateText, type LanguageModel, NoObjectGeneratedError, Output } from "ai";
import type { z } from "zod";
import { claudeCodeProblem } from "./claudeCode.js";
import { type Language, MESSAGES } from "./messages.js";
import { type ResolveOptions, resolveModel } from "./models.js";

const API_TIMEOUT_MS = 120_000;

export interface Usage {
  input: number;
  output: number;
}

export interface ModelRequest<T> {
  system: string;
  prompt: string;
  schema: z.ZodType<T>;
  images?: { data: Uint8Array; mediaType: string }[];
  signal?: AbortSignal;
}

export type ModelCall = <T>(request: ModelRequest<T>) => Promise<{ value: T; usage: Usage }>;

/** The model answered, but not in the agreed format. */
export class ModelFailure extends Error {
  override name = "ModelFailure";
  constructor(message: string, readonly usage: Usage = { input: 0, output: 0 }, options?: ErrorOptions) {
    super(message, options);
  }
}

/** The provider did not answer. The message is safe to show, details stay in `cause`. */
export class ProviderFailure extends Error {
  override name = "ProviderFailure";
}

export interface CallOptions {
  language?: Language;
  apiTimeoutMs?: number;
}

/** One question to the model, with an answer that fits the schema. */
export function modelCall(model: LanguageModel, { language = "en", apiTimeoutMs = API_TIMEOUT_MS }: CallOptions = {}): ModelCall {
  const say = MESSAGES[language];
  const ownTimeout = typeof model !== "string" && model.provider === "claude-code";
  return async ({ system, prompt, schema, images = [], signal }) => {
    const limits = [...(signal ? [signal] : []), ...(ownTimeout ? [] : [AbortSignal.timeout(apiTimeoutMs)])];
    try {
      const result = await generateText({
        model, system, output: Output.object({ schema }), maxRetries: 2,
        messages: [{ role: "user", content: [...images.map((image) => ({ type: "file" as const, ...image })), { type: "text", text: prompt }] }],
        abortSignal: limits.length ? AbortSignal.any(limits) : undefined,
      });
      return { value: result.output, usage: { input: result.usage.inputTokens ?? 0, output: result.usage.outputTokens ?? 0 } };
    } catch (cause) {
      if (NoObjectGeneratedError.isInstance(cause)) throw new ModelFailure(say.badFormat, { input: cause.usage?.inputTokens ?? 0, output: cause.usage?.outputTokens ?? 0 }, { cause });
      const problem = claudeCodeProblem(cause);
      throw new ProviderFailure(problem ? say.claudeCode[problem] : say.noAnswer, { cause });
    }
  };
}

/** `resolveModel` and `modelCall` in one step. */
export const resolveCall = (spec: string | undefined, options: ResolveOptions & CallOptions): ModelCall => modelCall(resolveModel(spec, options), options);
