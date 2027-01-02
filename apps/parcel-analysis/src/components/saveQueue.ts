import type { ProjectPatch } from "@/lib/project";
import { Refused } from "./api";

interface Options {
  send: (id: string, patch: ProjectPatch, version: string) => Promise<{ version?: string }>;
  /** Why some changes are not saved yet, or an empty text. */
  onUnsaved: (reason: string) => void;
  /** The server has taken a change that the person made. */
  onSaved?: () => void;
  /** The project was changed somewhere else first, so this change is lost. */
  onOutdated: (id: string, error: unknown) => void;
  offline: () => string;
  delay?: number;
  again?: number;
}

/** Changes of each plot that wait for their turn. One request goes at a time, and a change that failed is sent again only together with the newer ones. */
export function saveQueue({ send, onUnsaved, onSaved, onOutdated, offline, delay = 250, again = 5_000 }: Options) {
  const waiting = new Map<string, ProjectPatch>();
  const reasons = new Map<string, string>();
  const versions = new Map<string, string>();
  const counts = new Map<string, number>();
  let sending: { id: string; patch: ProjectPatch } | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let queue: Promise<void> = Promise.resolve();

  const settle = (id: string, reason: string) => {
    if (reason) reasons.set(id, reason);
    else reasons.delete(id);
    onUnsaved([...reasons.values()][0] ?? "");
  };
  const later = (ms: number) => {
    clearTimeout(timer);
    timer = setTimeout(() => void flush(), ms);
  };
  /** The one place where the server has accepted a state of the project. */
  const accepted = (id: string, version: string | undefined) => {
    versions.set(id, version ?? "");
    counts.set(id, (counts.get(id) ?? 0) + 1);
  };

  async function sendOne(id: string): Promise<void> {
    const patch = waiting.get(id);
    if (!patch) return;
    waiting.delete(id);
    sending = { id, patch };
    try {
      const { version } = await send(id, patch, versions.get(id) ?? "");
      accepted(id, version);
      settle(id, "");
      onSaved?.();
    } catch (error) {
      if (error instanceof Refused && error.status === 412) {
        drop(id);
        return onOutdated(id, error);
      }
      const newer = waiting.get(id);
      waiting.set(id, { ...patch, ...newer });
      settle(id, error instanceof Refused ? error.message : offline());
      // Sent again unchanged it would be refused again, so it waits for the next change or the button.
      const refused = error instanceof Refused && error.status < 500 && error.status !== 429;
      if (newer || !refused) later(newer ? delay : again);
    } finally {
      sending = null;
    }
  }
  function flush(): Promise<void> {
    clearTimeout(timer);
    queue = queue.then(async () => { for (const id of [...waiting.keys()]) await sendOne(id); });
    return queue;
  }
  function drop(id: string): boolean {
    settle(id, "");
    return waiting.delete(id);
  }

  return {
    /** Forgets what waits, because the person has agreed to lose it. */
    forget() {
      clearTimeout(timer);
      for (const id of [...waiting.keys()]) drop(id);
    },
    add(id: string, patch: ProjectPatch) {
      waiting.set(id, { ...waiting.get(id), ...patch });
      later(delay);
    },
    flush, drop, accepted,
    failed: () => reasons.size > 0,
    version: (id: string) => versions.get(id),
    /** Grows with every accepted state, to see whether an answer is older than it. */
    count: (id: string) => counts.get(id) ?? 0,
    /** What the server does not have yet, or has not answered for. */
    unsent: (id: string): ProjectPatch | null => {
      const now = sending?.id === id ? sending.patch : null;
      const next = waiting.get(id);
      return now || next ? { ...now, ...next } : null;
    },
  };
}
