import { type ModelCall, resolveCall as resolve, type Usage } from "agent-models";
import { spoken } from "language";

export { type ModelCall, modelCall, ModelFailure, ModelUnavailable, ProviderFailure, type Usage } from "agent-models";

export const DEFAULT_MODEL = "claude-code:opus";

export const addUsage = (a: Usage, b: Usage): Usage => ({ input: a.input + b.input, output: a.output + b.output });

export const resolveCall = (spec: string | undefined, env: Record<string, string | undefined>): ModelCall => resolve(spec, { env, language: spoken() });
