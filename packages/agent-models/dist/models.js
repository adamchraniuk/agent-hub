import { createAnthropic } from "@ai-sdk/anthropic";
import { createGoogle } from "@ai-sdk/google";
import { createOpenAI } from "@ai-sdk/openai";
import { createXai } from "@ai-sdk/xai";
import { claudeCodeModel } from "./claudeCode.js";
import { MESSAGES } from "./messages.js";
const CLAUDE_CODE = "claude-code";
export const DEFAULT_MODEL = "claude-code:haiku";
const API_PROVIDERS = {
    anthropic: { key: "ANTHROPIC_API_KEY", create: (id, apiKey) => createAnthropic({ apiKey })(id) },
    google: { key: "GOOGLE_GENERATIVE_AI_API_KEY", create: (id, apiKey) => createGoogle({ apiKey })(id) },
    openai: { key: "OPENAI_API_KEY", create: (id, apiKey) => createOpenAI({ apiKey })(id) },
    xai: { key: "XAI_API_KEY", create: (id, apiKey) => createXai({ apiKey })(id) },
};
export const PROVIDERS = [CLAUDE_CODE, ...Object.keys(API_PROVIDERS)];
/** The setting is missing or wrong, or its key is not there. The message is safe to show. */
export class ModelUnavailable extends Error {
    name = "ModelUnavailable";
}
/** Turns `provider:model` into a model of the AI SDK. Throws `ModelUnavailable`, and never falls back to another provider. */
export function resolveModel(spec, { env, variable = "MODEL", language = "en", claudeCodeTimeoutMs }) {
    const say = MESSAGES[language];
    const match = /^([a-z-]+):([A-Za-z0-9][A-Za-z0-9._:/-]{0,99})$/.exec((spec ?? "").trim());
    if (!match)
        throw new ModelUnavailable(say.badSetting(variable, DEFAULT_MODEL));
    const [, provider, id] = match;
    if (provider === CLAUDE_CODE)
        return claudeCodeModel(id, { timeoutMs: claudeCodeTimeoutMs });
    if (!Object.hasOwn(API_PROVIDERS, provider))
        throw new ModelUnavailable(say.unknownProvider(variable, PROVIDERS.join(", ")));
    const { key, create } = API_PROVIDERS[provider];
    const apiKey = env[key]?.trim();
    if (!apiKey)
        throw new ModelUnavailable(say.noKey(key));
    return create(id, apiKey);
}
