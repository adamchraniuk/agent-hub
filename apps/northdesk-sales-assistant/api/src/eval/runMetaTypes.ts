import type { RunMeta as AnyRunMeta } from "evals";

/** Kept with every model run, transcript import and batch. The model is the chat model spec, or who played the assistant for an imported transcript. */
export type RunMeta = AnyRunMeta & Required<Pick<AnyRunMeta, "promptHash" | "toolsHash">>;
