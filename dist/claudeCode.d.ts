import { type LanguageModel } from "ai";
import { type ClaudeCodeProblem } from "./messages.js";
type Model = Extract<LanguageModel, {
    specificationVersion: "v4";
}>;
export declare const passedEnv: (env: Record<string, string | undefined>) => Record<string, string>;
/** Runs the program and gives back its standard output. Tests put their own in its place. */
export type RunClaude = (args: string[], input: string, signal: AbortSignal) => Promise<string>;
export declare const claudeCodeProblem: (error: unknown) => ClaudeCodeProblem | null;
/**
 * A model that answers through the Claude Code login on this computer, for your own local work only.
 * It gets no tools, settings or project files. The answer comes in one piece.
 */
export declare function claudeCodeModel(modelId: string, { run, timeoutMs }?: {
    run?: RunClaude;
    timeoutMs?: number;
}): Model;
export {};
