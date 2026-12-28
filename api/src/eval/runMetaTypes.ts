/** What produced a run: kept with every model run, transcript import and batch, so a comparison can say what changed. */
export type RunMeta = {
  git: { commit: string | null; dirty: boolean | null };
  /** Hash of the system prompt rendered with a fixed date, so only a change of wording changes it. */
  promptHash: string;
  /** Hash of the tool names, descriptions and input schemas. */
  toolsHash: string;
  /** The chat model spec, or who played the assistant for an imported transcript. */
  model: string;
  startedAt: string;
  finishedAt?: string;
};
