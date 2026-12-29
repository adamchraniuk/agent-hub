import type { RuleOutcome, RuleVerdict } from "../../../shared/types.ts";

// Types only, so the web app can import them without pulling in Bun or Node modules.

export type Outcome = RuleVerdict["outcome"];

export type Tally = { compared: number; agreed: number; wrong: number; undecided: number };

/** Everything a later run is compared against: what was asked, of whom, and under which settings. */
export type RulesRunMeta = {
  id: string;
  ranAt: string;
  /** Short commit of the checkout; `null` outside a git checkout. */
  commit: string | null;
  /** Uncommitted changes were present, so `commit` alone does not reproduce the run. */
  dirty: boolean | null;
  questionsVersion: string;
  /** Hash of the judge's fixed wording (system prompt, app description, verdict criteria); catches an edit made without bumping `questionsVersion`. */
  judgePromptHash: string;
  judge: { provider: string; model: string };
  examples: boolean;
  /** The threshold every number of this run uses: the one the app uses for this judge. */
  threshold: number;
  /** What the sweep on dev would choose; differs from `threshold` when the constant should be updated. */
  chosenThreshold: number | null;
  sweep: { threshold: number; dev: Tally }[];
  repeat: number;
  /** Hash of every rule's question and examples, keyed by id and version. */
  rulesHash: string;
  ruleHashes: Record<string, { version: number; hash: string }>;
  /** Hash of the sample conversations and their labels. */
  samplesHash: string;
  samples: number;
  /** Questions the run set out to ask; fewer records means it stopped early. */
  planned: number;
  stoppedBecause?: string;
};

export type RuleClass = "regression" | "improved" | "unchanged" | "unstable" | "not_compared";

export type Interval = { low: number; high: number };

export type Side = {
  compared: number;
  agreed: number;
  wrong: number;
  undecided: number;
  agreement: number | null;
  interval: Interval | null;
};

export type ChangedQuestion = {
  conversationId: string;
  label: RuleOutcome;
  baseline: Outcome;
  latest: Outcome;
  direction: "worse" | "better";
};

export type RuleComparison = {
  ruleId: string;
  class: RuleClass;
  /** Questions asked in both runs. */
  paired: number;
  baseline: Side;
  latest: Side & { unstableShare: number | null };
  worse: number;
  better: number;
  /** One-sided exact p for the direction that has more questions. */
  pValue: number | null;
  /** The question or examples the judge read differ from the baseline's. */
  ruleTextChanged: boolean;
  changed: ChangedQuestion[];
};

export type ContextChange = { setting: string; baseline: string; latest: string };

export type RunComparison = {
  baselineId: string;
  latestId: string;
  /** Settings that differ from the baseline: a change in agreement is then expected, not a surprise. */
  context: ContextChange[];
  rules: RuleComparison[];
  regressions: number;
};

/** One baseline per judge provider: comparing one judge's run with another judge's says nothing about either. */
export type Baselines = Record<string, { runId: string; setAt: string }>;

export type JudgeRunSummary = {
  meta: Omit<RulesRunMeta, "sweep" | "ruleHashes">;
  all: Tally;
  test: Tally;
  isBaseline: boolean;
};

/** What the Quality tab shows of `bun run eval:rules`: stored runs, newest first, and each judge's latest run against its baseline. */
export type JudgeRunsView = {
  runs: JudgeRunSummary[];
  baselines: Baselines;
  comparisons: RunComparison[];
};
