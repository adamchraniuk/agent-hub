import { compareRuns } from "../eval/rulesCompare.ts";
import { splitOf, tally } from "../eval/rulesScore.ts";
import { listRuns, pairsToCompare, readBaselines, RULE_RUNS_DIR } from "../eval/rulesStore.ts";
import type { JudgeRunsView } from "../eval/rulesTypes.ts";

export type { JudgeRunSummary, JudgeRunsView } from "../eval/rulesTypes.ts";



export async function judgeRunsView(dir = RULE_RUNS_DIR): Promise<JudgeRunsView> {
  const runs = await listRuns(dir);
  const baselines = await readBaselines(dir);
  const baselineIds = new Set(Object.values(baselines).map((item) => item.runId));
  return {
    runs: [...runs].reverse().map(({ meta, records }) => {
      const { sweep: _sweep, ruleHashes: _hashes, ...rest } = meta;
      return {
        meta: rest,
        all: tally(records, meta.threshold),
        test: tally(records.filter((record) => splitOf(record.conversationId) === "test"), meta.threshold),
        isBaseline: baselineIds.has(meta.id),
      };
    }),
    baselines,
    comparisons: pairsToCompare(runs, baselines).map(({ baseline, latest }) => compareRuns(baseline, latest)),
  };
}
