import { createHash } from "node:crypto";
import type { RunMeta } from "./types";

/** First 12 hex characters of SHA-256: short enough to read in a report, long enough not to collide here. */
export function hashText(text: string): string {
  return createHash("sha256").update(text).digest("hex").slice(0, 12);
}

/** Keys sorted at every level, so the same value always serialises (and hashes) the same. */
export function stableJson(value: unknown): string {
  const sort = (item: unknown): unknown => {
    if (Array.isArray(item)) return item.map(sort);
    if (item && typeof item === "object") {
      return Object.fromEntries(
        Object.entries(item as Record<string, unknown>)
          .filter(([, entry]) => entry !== undefined)
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([key, entry]) => [key, sort(entry)]),
      );
    }
    return item;
  };
  return JSON.stringify(sort(value));
}

/** One hash for a set of scenarios, whatever their order. */
export const setHash = (scenarios: { id: string; contentHash: string }[]): string =>
  hashText(scenarios.map(({ id, contentHash }) => `${id}:${contentHash}`).sort().join("\n"));

export type Exec = (command: string[]) => { ok: boolean; stdout: string };

const exec: Exec = (command) => {
  try {
    const result = Bun.spawnSync(command, { cwd: import.meta.dir, stdout: "pipe", stderr: "ignore" });
    return { ok: result.exitCode === 0, stdout: result.stdout.toString() };
  } catch {
    return { ok: false, stdout: "" };
  }
};

/** The checked-out commit and whether the working tree has changes; nulls outside a git checkout. */
export function gitState(run: Exec = exec): RunMeta["git"] {
  const head = run(["git", "rev-parse", "HEAD"]);
  if (!head.ok) return { commit: null, dirty: null };
  const status = run(["git", "status", "--porcelain"]);
  return { commit: head.stdout.trim().slice(0, 12), dirty: status.ok ? status.stdout.trim().length > 0 : null };
}
