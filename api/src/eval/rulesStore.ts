import { mkdir, readdir } from "node:fs/promises";
import { join } from "node:path";
import type { RulesRun } from "./rulesRun.ts";
import type { Baselines } from "./rulesTypes.ts";

export type { Baselines } from "./rulesTypes.ts";

export const RULE_RUNS_DIR = join(import.meta.dir, "../../../evals/results/rules");
const BASELINE_FILE = "baseline.json";


export async function listRuns(dir = RULE_RUNS_DIR): Promise<RulesRun[]> {
  const names = await readdir(dir).catch(() => [] as string[]);
  const runs: RulesRun[] = [];
  for (const name of names.filter((item) => item.endsWith(".json") && item !== BASELINE_FILE).sort()) {
    const run = (await Bun.file(join(dir, name)).json()) as Partial<RulesRun>;
    // Files from before runs carried metadata cannot be compared with anything; they are skipped, not misread.
    if (run.meta?.id && Array.isArray(run.records)) runs.push(run as RulesRun);
  }
  return runs.sort((a, b) => a.meta.ranAt.localeCompare(b.meta.ranAt));
}

export async function writeRun(run: RulesRun, dir = RULE_RUNS_DIR): Promise<void> {
  await mkdir(dir, { recursive: true });
  await Bun.write(join(dir, `${run.meta.id}.json`), `${JSON.stringify(run, null, 2)}\n`);
}

export async function readBaselines(dir = RULE_RUNS_DIR): Promise<Baselines> {
  const file = Bun.file(join(dir, BASELINE_FILE));
  return (await file.exists()) ? ((await file.json()) as Baselines) : {};
}

export async function setBaseline(run: RulesRun, setAt: string, dir = RULE_RUNS_DIR): Promise<Baselines> {
  const baselines = { ...(await readBaselines(dir)), [run.meta.judge.provider]: { runId: run.meta.id, setAt } };
  await mkdir(dir, { recursive: true });
  await Bun.write(join(dir, BASELINE_FILE), `${JSON.stringify(baselines, null, 2)}\n`);
  return baselines;
}

/** Per provider with a baseline: that baseline and the newest later run of the same provider, if any. */
export function pairsToCompare(runs: RulesRun[], baselines: Baselines): { baseline: RulesRun; latest: RulesRun }[] {
  return Object.values(baselines).flatMap(({ runId }) => {
    const baseline = runs.find((run) => run.meta.id === runId);
    if (!baseline) return [];
    const latest = runs
      .filter((run) => run.meta.judge.provider === baseline.meta.judge.provider && run.meta.ranAt > baseline.meta.ranAt)
      .at(-1);
    return latest ? [{ baseline, latest }] : [];
  });
}
