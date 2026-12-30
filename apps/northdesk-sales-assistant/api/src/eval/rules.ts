import { join } from "node:path";
import { endUsage, evalUsage } from "model-usage";
import type { GoldenRule } from "../../../shared/types.ts";
import { QUALITY } from "../data.ts";
import type { JudgeFailure } from "../judge/index.ts";
import { APP_DESCRIPTION, RULE_JUDGE_SYSTEM, RULE_OPTIONS, RULE_QUESTIONS_VERSION } from "../quality/judgePrompt.ts";
import { createRuleJudges, ruleThreshold, type RuleJudge } from "../quality/ruleJudge.ts";
import type { SampleConversation } from "../quality/store.ts";
import { compareRuns, comparisonMarkdown, type RunComparison } from "./rulesCompare.ts";
import { resultsMarkdown } from "./rulesReport.ts";
import { ruleHashes, runPass, sweepOf, type RulesRun } from "./rulesRun.ts";
import { listRuns, pairsToCompare, readBaselines, RULE_RUNS_DIR, setBaseline, writeRun } from "./rulesStore.ts";
import { gitState, hashText, stableJson } from "./runMeta.ts";

const EVALS_DIR = join(import.meta.dir, "../../../evals");

export type RulesCliDeps = {
  createJudges: (onFailure: (failure: JudgeFailure) => void) => RuleJudge[];
  rules: GoldenRule[];
  samples: SampleConversation[];
  runsDir: string;
  resultsReport: string;
  comparisonReport: string;
  now: () => Date;
  git: () => { commit: string | null; dirty: boolean | null };
  log: (line: string) => void;
  sleep?: (ms: number) => Promise<void>;
};

const hash = (value: unknown) => hashText(stableJson(value));

function option(argv: string[], name: string): string | undefined {
  const index = argv.indexOf(`--${name}`);
  const value = index === -1 ? undefined : argv[index + 1];
  return value === undefined || value.startsWith("--") ? undefined : value;
}

function runId(ranAt: Date, provider: string, examples: boolean): string {
  return `${ranAt.toISOString().slice(0, 19).replace(/:/g, "-")}Z-${provider}${examples ? "" : "-no-examples"}`;
}

async function writeReports(deps: RulesCliDeps, comparisons: RunComparison[]): Promise<void> {
  const titles = new Map(deps.rules.map((rule) => [rule.id, rule.title]));
  const runs = await listRuns(deps.runsDir);
  await Bun.write(deps.resultsReport, resultsMarkdown(runs, await readBaselines(deps.runsDir), titles));
  await Bun.write(
    deps.comparisonReport,
    comparisons.length > 0
      ? comparisons.map((comparison) => comparisonMarkdown(comparison, titles)).join("\n")
      : "# Golden-rule judge: latest run against the baseline\n\nNothing to compare: set a baseline with `bun run eval:rules --set-baseline`, then run again.\n",
  );
}

async function storedComparisons(deps: RulesCliDeps): Promise<RunComparison[]> {
  const runs = await listRuns(deps.runsDir);
  return pairsToCompare(runs, await readBaselines(deps.runsDir)).map(({ baseline, latest }) => compareRuns(baseline, latest));
}

function verdict(comparisons: RunComparison[], maxRegressions: number, deps: RulesCliDeps): number {
  let failed = false;
  for (const comparison of comparisons) {
    const regressed = comparison.rules.filter((rule) => rule.class === "regression").map((rule) => rule.ruleId);
    deps.log(
      `${comparison.latestId} against ${comparison.baselineId}: ${regressed.length} ${regressed.length === 1 ? "regression" : "regressions"}${regressed.length ? ` (${regressed.join(", ")})` : ""}${
        comparison.context.length ? `; settings differ: ${comparison.context.map((change) => change.setting).join(", ")}` : ""
      }`,
    );
    if (regressed.length > maxRegressions) failed = true;
  }
  return failed ? 1 : 0;
}

/**
 * `bun run eval:rules [--provider p] [--repeat n] [--no-examples] [--set-baseline [run-id]] [--max-regressions n]`,
 * or `--compare` / `--report` to work on stored runs without asking any judge. Returns the exit code.
 */
export async function main(argv: string[], deps: RulesCliDeps): Promise<number> {
  const maxRegressions = Number(option(argv, "max-regressions") ?? 0);
  const baselineId = option(argv, "set-baseline");

  if (argv.includes("--report")) {
    await writeReports(deps, await storedComparisons(deps));
    return 0;
  }
  if (baselineId) {
    const run = (await listRuns(deps.runsDir)).find((item) => item.meta.id === baselineId);
    if (!run) {
      deps.log(`No stored run ${baselineId}.`);
      return 1;
    }
    await setBaseline(run, deps.now().toISOString(), deps.runsDir);
    await writeReports(deps, await storedComparisons(deps));
    deps.log(`Baseline for ${run.meta.judge.provider} is now ${run.meta.id}.`);
    return 0;
  }
  if (argv.includes("--compare")) {
    const comparisons = await storedComparisons(deps);
    await writeReports(deps, comparisons);
    return verdict(comparisons, maxRegressions, deps);
  }

  const failures = new Map<string, string>();
  const only = option(argv, "provider");
  const examples = !argv.includes("--no-examples");
  const repeat = Math.max(1, Number(option(argv, "repeat") ?? 1));
  const judges = deps.createJudges((failure) => failures.set(failure.questionId, failure.reason)).filter(
    (judge) => !only || judge.provider === only,
  );
  if (judges.length === 0) {
    deps.log("No rule judge to run. Set JEV_API_KEY, or JUDGE_MODEL with its provider key (and check --provider).");
    return 1;
  }

  const git = deps.git();
  const ran: RulesRun[] = [];
  for (const judge of judges) {
    deps.log(`${judge.provider} (${judge.model})${examples ? "" : " without examples"}, ${repeat} ${repeat === 1 ? "answer" : "answers"} per question`);
    const ranAt = deps.now();
    const pass = await runPass({
      judge,
      rules: deps.rules,
      samples: deps.samples,
      failures,
      examples,
      repeat,
      concurrency: Number(option(argv, "concurrency") ?? (judge.provider === "model" ? 1 : 4)),
      paceMs: Number(option(argv, "pace-ms") ?? 0),
      log: deps.log,
      sleep: deps.sleep,
    });
    const hashes = ruleHashes(deps.rules, hash);
    const run: RulesRun = {
      meta: {
        id: runId(ranAt, judge.provider, examples),
        ranAt: ranAt.toISOString(),
        commit: git.commit,
        dirty: git.dirty,
        questionsVersion: RULE_QUESTIONS_VERSION,
        judgePromptHash: hash({ system: RULE_JUDGE_SYSTEM, app: APP_DESCRIPTION, options: RULE_OPTIONS }),
        judge: { provider: judge.provider, model: judge.model },
        examples,
        threshold: ruleThreshold(judge.provider),
        ...sweepOf(pass.records),
        repeat,
        rulesHash: hash(hashes),
        ruleHashes: hashes,
        samplesHash: hash(deps.samples),
        samples: deps.samples.length,
        planned: pass.planned,
        ...(pass.stoppedBecause ? { stoppedBecause: pass.stoppedBecause } : {}),
      },
      records: pass.records,
    };
    await writeRun(run, deps.runsDir);
    ran.push(run);
  }

  const comparisons = await storedComparisons(deps);
  await writeReports(deps, comparisons);
  const code = verdict(comparisons, maxRegressions, deps);
  if (argv.includes("--set-baseline")) {
    for (const run of ran) await setBaseline(run, deps.now().toISOString(), deps.runsDir);
    await writeReports(deps, comparisons);
    deps.log(`Baseline set: ${ran.map((run) => run.meta.id).join(", ")}.`);
    // Setting a baseline accepts this run, so a regression against the previous one does not fail it.
    return 0;
  }
  return code;
}

if (import.meta.main) {
  evalUsage();
  process.exitCode = await main(process.argv.slice(2), {
    createJudges: (onFailure) => createRuleJudges(process.env, onFailure),
    rules: QUALITY.rules,
    samples: QUALITY.samples,
    runsDir: RULE_RUNS_DIR,
    resultsReport: join(EVALS_DIR, "rules-results.md"),
    comparisonReport: join(EVALS_DIR, "rules-comparison.md"),
    now: () => new Date(),
    git: () => gitState(),
    log: (line) => console.log(line),
  });
  await endUsage();
}
