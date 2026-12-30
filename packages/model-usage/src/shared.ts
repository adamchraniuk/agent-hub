import { AsyncLocalStorage } from "node:async_hooks";
import type { Database } from "database";
import type { Source, Work } from "./context";

interface Shared {
  work: AsyncLocalStorage<Work>;
  usual: Source;
  db?: Database;
  pausedUntil: number;
  writing: Set<Promise<void>>;
}

/** Belongs to the process, because Next.js copies this module into several bundles. */
export const shared = (): Shared => {
  const holder = globalThis as unknown as Record<symbol, Shared | undefined>;
  return (holder[Symbol.for("model-usage")] ??= { work: new AsyncLocalStorage(), usual: "internal", pausedUntil: 0, writing: new Set() });
};
