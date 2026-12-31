/** What produced a run, so a comparison can say what changed. */
export type RunMeta = {
  git: { commit: string | null; dirty: boolean | null };
  /** Hash of the instructions with a fixed date, so only a change of wording changes it. */
  promptHash?: string;
  /** Hash of the tool names, descriptions and input schemas. */
  toolsHash?: string;
  model: string;
  startedAt: string;
  finishedAt?: string;
};

export type BatchMeta = RunMeta & {
  repeat: number;
  /** The days on which the scenarios play. */
  today: string[];
  /** Hash of the ids and contents of the scenarios in the batch. */
  scenarioSetHash: string;
  scenarioIds: string[];
  /** Nothing in it is random, so one run is enough to show a regression. */
  deterministic?: true;
  /** Only some of the scenarios were chosen. */
  narrowed?: true;
};

/** One thing expected of a run. */
export type Check = {
  id: string;
  expected: string;
  pass: boolean;
  /** The kind of result, when pass and fail say too little, such as "empty" or "silently wrong". */
  mark?: string;
  /** What came instead. */
  actual?: string;
};

export type ExpectationTally = {
  expected: string;
  runs: number;
  passed: number;
  /** How many runs ended with each mark. */
  marks?: Record<string, number>;
  /** What came instead in the runs that failed, each thing once. */
  actual?: string[];
};

/** One scenario's results within a batch; `runs` counts runs that reached the model, `notRun` the ones a provider outage stopped. */
export type BatchScenario = {
  title: string;
  category: string;
  contentHash: string;
  runs: number;
  passed: number;
  notRun: number;
  expectations: Record<string, ExpectationTally>;
};

export type Batch<Meta extends BatchMeta = BatchMeta> = {
  id: string;
  createdAt: string;
  finishedAt?: string;
  status: "running" | "finished";
  meta: Meta;
  scenarios: Record<string, BatchScenario>;
};

export type BaselineMark = { batchId: string; setAt: string };

export type ComparisonClass = "regression" | "fixed" | "unchanged" | "flaky" | "new" | "removed" | "not_run";

type Rate = { runs: number; passed: number };

export type ExpectationChange = {
  expectationId: string;
  expected: string;
  baseline: Rate & Pick<ExpectationTally, "marks">;
  current: Rate & Pick<ExpectationTally, "marks">;
  /** `started_failing`: passed in every baseline run, now fails in at least one. `other_mark`: neither, but it ends in another way. */
  change: "started_failing" | "stopped_failing" | "other_mark";
};

export type ScenarioComparison = {
  scenarioId: string;
  title: string;
  class: ComparisonClass;
  baseline?: Rate;
  current?: Rate;
  /** The scenario's content differs between the two batches, so part of the change may be the scenario's. */
  scenarioEdited: boolean;
  expectations: ExpectationChange[];
};

export type Comparison = {
  baselineId: string;
  batchId: string;
  /** What differs in the batches' metadata: prompt, tools, model, git commit, scenario days, repeat. */
  changed: string[];
  counts: Record<ComparisonClass, number>;
  scenarios: ScenarioComparison[];
};
