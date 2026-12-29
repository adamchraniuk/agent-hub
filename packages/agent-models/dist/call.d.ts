import { type LanguageModel } from "ai";
import type { z } from "zod";
import { type Language } from "./messages.js";
import { type ResolveOptions } from "./models.js";
export interface Usage {
    input: number;
    output: number;
}
export interface ModelRequest<T> {
    system: string;
    prompt: string;
    schema: z.ZodType<T>;
    images?: {
        data: Uint8Array;
        mediaType: string;
    }[];
    signal?: AbortSignal;
}
export type ModelCall = <T>(request: ModelRequest<T>) => Promise<{
    value: T;
    usage: Usage;
}>;
/** The model answered, but not in the agreed format. */
export declare class ModelFailure extends Error {
    readonly usage: Usage;
    name: string;
    constructor(message: string, usage?: Usage, options?: ErrorOptions);
}
/** The provider did not answer. The message is safe to show, details stay in `cause`. */
export declare class ProviderFailure extends Error {
    name: string;
}
export interface CallOptions {
    language?: Language;
    apiTimeoutMs?: number;
}
/** One question to the model, with an answer that fits the schema. */
export declare function modelCall(model: LanguageModel, { language, apiTimeoutMs }?: CallOptions): ModelCall;
/** `resolveModel` and `modelCall` in one step. */
export declare const resolveCall: (spec: string | undefined, options: ResolveOptions & CallOptions) => ModelCall;
