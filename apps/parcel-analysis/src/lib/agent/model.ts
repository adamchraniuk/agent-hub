import type { ModelCall, Usage } from "agent-models";
import { spoken } from "language";
import { trackedCall } from "model-usage";

export { type ModelCall, modelCall, ModelFailure, ModelUnavailable, ProviderFailure, type Usage } from "agent-models";

export const DEFAULT_MODEL = "claude-code:opus";

export const addUsage = (a: Usage, b: Usage): Usage => ({ input: a.input + b.input, output: a.output + b.output });

/** What the model is asked for, as the hub shows it in its costs. */
export type Purpose = "command" | "place" | "file" | "drawing" | "zoning" | "skill" | "layout" | "revise" | "plants";

export const resolveCall = (spec: string, env: Record<string, string | undefined>, purpose?: Purpose): ModelCall => trackedCall(spec, { app: "parcel", purpose, env, language: spoken() });
