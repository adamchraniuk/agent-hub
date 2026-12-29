import { createGoogle } from "@ai-sdk/google";
import { createOpenAI } from "@ai-sdk/openai";
import type { ImageModel } from "ai";
import { MESSAGES } from "./messages";
import { ModelUnavailable, type ResolveOptions } from "./models";

const PROVIDERS = {
  google: { key: "GOOGLE_GENERATIVE_AI_API_KEY", create: (id: string, apiKey: string): ImageModel => createGoogle({ apiKey }).image(id) },
  openai: { key: "OPENAI_API_KEY", create: (id: string, apiKey: string): ImageModel => createOpenAI({ apiKey }).image(id) },
};

/** Turns `provider:model` into a model that makes pictures. The Claude Code login cannot make them, so a key is always needed. */
export function resolveImageModel(spec: string | undefined, { env, variable = "IMAGE_MODEL", language = "en" }: Omit<ResolveOptions, "claudeCodeTimeoutMs">): ImageModel {
  const say = MESSAGES[language];
  const match = /^([a-z-]+):([A-Za-z0-9][A-Za-z0-9._:/-]{0,99})$/.exec((spec ?? "").trim());
  if (!match) throw new ModelUnavailable(say.badSetting(variable, "google:<model>"));
  if (!Object.hasOwn(PROVIDERS, match[1]!)) throw new ModelUnavailable(say.unknownProvider(variable, Object.keys(PROVIDERS).join(", ")));
  const { key, create } = PROVIDERS[match[1] as keyof typeof PROVIDERS];
  const apiKey = env[key]?.trim();
  if (!apiKey) throw new ModelUnavailable(say.noKey(key));
  return create(match[2]!, apiKey);
}
