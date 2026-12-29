import type { LanguageModel } from "ai";
import { type Language } from "./messages.js";
export declare const DEFAULT_MODEL = "claude-code:haiku";
export declare const PROVIDERS: readonly string[];
/** The setting is missing or wrong, or its key is not there. The message is safe to show. */
export declare class ModelUnavailable extends Error {
    name: string;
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
export declare function resolveModel(spec: string | undefined, { env, variable, language, claudeCodeTimeoutMs }: ResolveOptions): LanguageModel;
