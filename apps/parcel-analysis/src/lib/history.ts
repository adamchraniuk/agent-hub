const MOST = 100;

interface Step<T> {
  at: number;
  state: T;
  /** The agent made this change, not the person. */
  agent?: true;
}

export interface History<T> {
  past: Step<T>[];
  next: Step<T>[];
  /** Changes with the same gesture, such as one drag, are taken back together. */
  gesture: string | null;
}

export const emptyHistory = <T,>(): History<T> => ({ past: [], next: [], gesture: null });

export function recorded<T>(h: History<T>, before: Step<T>, gesture: string | null = null): History<T> {
  if (gesture !== null && gesture === h.gesture && h.past.at(-1)?.at === before.at) return h;
  return { past: [...h.past, before].slice(-MOST), next: [], gesture };
}

/** One step back or forward. `now` gives the present state of the variant that the step changes. Null when there is nothing to take back. */
export function stepped<T>(h: History<T>, to: "past" | "next", now: (at: number) => T): { history: History<T>; step: Step<T> } | null {
  const step = h[to].at(-1);
  if (!step) return null;
  const other = to === "past" ? "next" : "past";
  return { step, history: { ...h, [to]: h[to].slice(0, -1), [other]: [...h[other], { ...step, state: now(step.at) }], gesture: null } };
}
