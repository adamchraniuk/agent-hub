import type { ChildProcess } from "node:child_process";

const WAIT_MS = 6000;
const LOOK_MS = 50;

const send = (group: number, signal: NodeJS.Signals | 0): boolean => {
  try { return process.kill(-group, signal); } catch { return false; }
};

/** Asks programs started as groups of their own to end. Waits for the whole group: a starter such as "bun run" ends at once and may leave its server alive. What still lives after the wait is killed when `force` is set. */
export async function stopGroups(children: ChildProcess[], { force, waitMs = WAIT_MS }: { force: boolean; waitMs?: number }): Promise<void> {
  await Promise.all(children.map(async ({ pid }) => {
    if (!pid || !send(pid, "SIGTERM")) return;
    for (const end = Date.now() + waitMs; Date.now() < end; await new Promise((done) => setTimeout(done, LOOK_MS))) if (!send(pid, 0)) return;
    if (force) send(pid, "SIGKILL");
  }));
}
