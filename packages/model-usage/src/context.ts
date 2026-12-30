import { shared } from "./shared";

/** "web" is the hub's chat, "page" an agent's own page. "internal" is work that nobody asked for directly. */
export type Source = "web" | "mcp" | "page" | "extension" | "eval" | "internal";

/** For whom and for what the model works. */
export interface Work {
  person?: string;
  /** The hub's task. */
  run?: string;
  source?: Source;
  /** For an app that has one model for everything. The purpose given with the model goes first. */
  purpose?: string;
}

/** Tells an agent for which of its tasks the hub asks. */
export const RUN_HEADER = "x-hub-run";

export const currentWork = (): Work => shared().work.getStore() ?? {};

/** All model calls inside belong to this work, also while an answer is still being streamed. */
export const asUsage = <T>(work: Work, inside: () => T): T => shared().work.run({ ...currentWork(), ...work }, inside);

/** Only the hub may name a task, or anybody could add costs to somebody else's. */
export function fromRequest(who: { id: string; viaHub: boolean }, headers: Pick<Headers, "get">): Work {
  if (!who.viaHub) return { person: who.id, source: "page" };
  const run = headers.get(RUN_HEADER);
  return { person: who.id, source: "web", ...(run && /^[\w-]{1,80}$/.test(run) && { run }) };
}

/** For a script that tests a model: everything it asks counts as a test. */
export const evalUsage = (): void => { shared().usual = "eval"; };
