import { createAnthropic } from "@ai-sdk/anthropic";
import { createGoogle } from "@ai-sdk/google";
import { createOpenAI } from "@ai-sdk/openai";
import { createXai } from "@ai-sdk/xai";
import type { LanguageModel } from "ai";
import { claudeCodeModel } from "./claudeCode.js";
import { type Language, MESSAGES } from "./messages.js";

const CLAUDE_CODE = "claude-code";
export const DEFAULT_MODEL = "claude-code:haiku";

const API_PROVIDERS = {
  anthropic: { key: "ANTHROPIC_API_KEY", create: (id: string, apiKey: string): LanguageModel => createAnthropic({ apiKey })(id) },
  google: { key: "GOOGLE_GENERATIVE_AI_API_KEY", create: (id: string, apiKey: string): LanguageModel => createGoogle({ apiKey })(id) },
  openai: { key: "OPENAI_API_KEY", create: (id: string, apiKey: string): LanguageModel => createOpenAI({ apiKey })(id) },
  xai: { key: "XAI_API_KEY", create: (id: string, apiKey: string): LanguageModel => createXai({ apiKey })(id) },
};

export const PROVIDERS: readonly string[] = [CLAUDE_CODE, ...Object.keys(API_PROVIDERS)];

/** The setting is missing or wrong, or its key is not there. The message is safe to show. */
export class ModelUnavailable extends Error {
  override name = "ModelUnavailable";
}

export interface ResolveOptions {
  env: Record<string, string | undefined>;
  /** The name of the setting, for the messages. */
  variable?: string;
  language?: Language;
  /** How long to wait for an answer from the Claude Code login. */
  claudeCodeTimeoutMs?: number;
}

/** Turns `provider:model` into a model of the AI SDK. Throws `ModelUnavailable`, and never falls back to another provider. */
export function resolveModel(spec: string | undefined, { env, variable = "MODEL", language = "en", claudeCodeTimeoutMs }: ResolveOptions): LanguageModel {
  const say = MESSAGES[language];
  const match = /^([a-z-]+):([A-Za-z0-9][A-Za-z0-9._:/-]{0,99})$/.exec((spec ?? "").trim());
  if (!match) throw new ModelUnavailable(say.badSetting(variable, DEFAULT_MODEL));
  const [, provider, id] = match as unknown as [string, string, string];
  if (provider === CLAUDE_CODE) return claudeCodeModel(id, { timeoutMs: claudeCodeTimeoutMs });
  if (!Object.hasOwn(API_PROVIDERS, provider)) throw new ModelUnavailable(say.unknownProvider(variable, PROVIDERS.join(", ")));
  const { key, create } = API_PROVIDERS[provider as keyof typeof API_PROVIDERS];
  const apiKey = env[key]?.trim();
  if (!apiKey) throw new ModelUnavailable(say.noKey(key));
  return create(id, apiKey);
}
