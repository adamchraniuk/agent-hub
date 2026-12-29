/** One step of a real run, for the replay on the architecture page. It never holds the user's words or the prompt. */
export interface Step {
  title: string;
  detail: string;
  /** Ids of graph boxes in the order in which the data visits them. */
  path: string[];
  ms: number | null;
  variant?: string;
}
export type Note = (step: Step) => void;

const FOR_HUB: Record<string, string | null> = { user: null, tab: null, "my-prices": null, screen: "hub", "api-needs": "api-agent", "api-builds": "api-agent", "api-revise": "api-agent" };
/** The same work, asked for by Agent Hub instead of this app's own screen. */
export const throughHub = (step: Step): Step => ({ ...step, path: step.path.map((id) => (id in FOR_HUB ? FOR_HUB[id]! : id)).filter(Boolean) });

/** Collects the steps of a run. A listener gets each one as soon as it is done. */
export function recorder(live?: Note): { trace: Step[]; note: Note } {
  const trace: Step[] = [];
  return { trace, note: (step) => { trace.push(step); live?.(step); } };
}
