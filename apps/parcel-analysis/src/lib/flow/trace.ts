/** One step of a real run, for a replay on the graph. It never holds the user's words or the prompt. */
export interface Step {
  title: string;
  detail?: string;
  /** Ids of graph boxes in the order in which the data visits them. */
  path: string[];
  ms: number | null;
  tone?: "ok" | "error";
}
export type Note = (step: Step) => void;
