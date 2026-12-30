import { anthropic } from "@ai-sdk/anthropic";
import { google } from "@ai-sdk/google";
import { openai } from "@ai-sdk/openai";
import { createXai } from "@ai-sdk/xai";
import type { LanguageModel } from "ai";
import { say } from "language";
import { tracked } from "model-usage";
import { claudeCodeModel } from "./claudeCode.ts";

type Env = Record<string, string | undefined>;

const CLAUDE_CODE = "claude-code";

const PROVIDERS = {
  google: { keyVariable: "GOOGLE_GENERATIVE_AI_API_KEY", create: (id: string) => google(id) },
  anthropic: { keyVariable: "ANTHROPIC_API_KEY", create: (id: string) => anthropic(id) },
  openai: { keyVariable: "OPENAI_API_KEY", create: (id: string) => openai(id) },
  xai: { keyVariable: "XAI_API_KEY", create: (id: string, apiKey: string) => createXai({ apiKey })(id) },
} satisfies Record<string, { keyVariable: string; create: (id: string, apiKey: string) => LanguageModel }>;

export type ResolvedModel =
  | { ok: true; model: LanguageModel; spec: string }
  | { ok: false; reason: () => string };

/** Resolves a `provider:model-id` spec, e.g. `google:gemini-3.5-flash-lite`. */
export function resolveModel(spec: string | undefined, variable: string, env: Env): ResolvedModel {
  const value = spec?.trim();
  if (!value) return { ok: false, reason: () => say(`Brak ${variable} w .env`, `${variable} is not set in .env`) };
  const separator = value.indexOf(":");
  const providerName = value.slice(0, separator);
  const modelId = value.slice(separator + 1);
  const track = <M extends LanguageModel>(model: M) => tracked(model, { app: "northdesk", model: value }) as M;
  if (providerName === CLAUDE_CODE && modelId) return { ok: true, model: claudeCodeModel(modelId, { track }), spec: value };
  if (separator < 1 || !modelId || !(providerName in PROVIDERS)) {
    const providers = [...Object.keys(PROVIDERS), CLAUDE_CODE].join(", ");
    return {
      ok: false,
      reason: () =>
        say(
          `${variable} musi mieć postać dostawca:id-modelu, a dostawca to jeden z: ${providers}`,
          `${variable} must look like provider:model-id, with provider one of ${providers}`,
        ),
    };
  }
  const provider = PROVIDERS[providerName as keyof typeof PROVIDERS];
  const apiKey = env[provider.keyVariable]?.trim();
  if (!apiKey) {
    return { ok: false, reason: () => say(`Brak ${provider.keyVariable} w .env`, `${provider.keyVariable} is not set in .env`) };
  }
  return { ok: true, model: track(provider.create(modelId, apiKey)), spec: value };
}
