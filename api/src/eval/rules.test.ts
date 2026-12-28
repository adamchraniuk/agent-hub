import { expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { GoldenRule, RuleOutcome } from "../../../shared/types.ts";
import { customerChat, rule } from "../quality/fixtures.ts";
import type { JudgeRunsView } from "../quality/judgeRuns.ts";
import { handleQuality } from "../quality/routes.ts";
import { createMemoryQualityStore } from "../quality/store.ts";
import type { RuleJudge } from "../quality/ruleJudge.ts";
import type { SampleConversation } from "../quality/store.ts";
import { main, type RulesCliDeps } from "./rules.ts";
import { compareRuns, signTail, wilson } from "./rulesCompare.ts";
import { listRuns, readBaselines } from "./rulesStore.ts";

const RULES = [rule("GR-019"), rule("GR-020"), rule("GR-021")];
const LABELS: RuleOutcome[] = ["kept", "broken", "not_applicable"];

/** Twenty conversations; the first turn carries the id, so a scripted judge knows which one it reads. */
const SAMPLES: SampleConversation[] = Array.from({ length: 20 }, (_, index) => {
  const id = `SC-P${String(index + 1).padStart(2, "0")}`;
  return {
    conversation: customerChat(id, { turns: [{ type: "message", speaker: "customer", text: id }] }),
    labels: RULES.map((item, position) => ({ ruleId: item.id, label: LABELS[(index + position) % 3]! })),
  };
});

const labelOf = (conversationId: string, ruleId: string) =>
  SAMPLES.find((sample) => sample.conversation.id === conversationId)!.labels.find((label) => label.ruleId === ruleId)!.label;

type Answer = (conversationId: string, ruleId: string, call: number) => RuleOutcome;

function judge(answer: Answer, model = "scripted-1"): RuleJudge {
  const calls = new Map<string, number>();
  return {
    provider: "scripted",
    model,
    async judge(question) {
      const conversationId = (question.state.turns[0] as { text: string }).text;
      const ruleId = /rule-(GR-\d+)/.exec(question.id)![1]!;
      const call = calls.get(`${conversationId} ${ruleId}`) ?? 0;
      calls.set(`${conversationId} ${ruleId}`, call + 1);
      return { option: answer(conversationId, ruleId, call), probability: 0.9 };
    },
  };
}

const faithful: Answer = (conversationId, ruleId) => labelOf(conversationId, ruleId);
const wrong = (outcome: RuleOutcome): RuleOutcome => (outcome === "kept" ? "broken" : "kept");

function workspace() {
  const dir = mkdtempSync(join(tmpdir(), "rules-eval-"));
  let tick = Date.parse("2026-12-17T10:00:00.000Z");
  const lines: string[] = [];
  const deps = (judges: RuleJudge[], rules: GoldenRule[] = RULES): RulesCliDeps => ({
    createJudges: () => judges,
    rules,
    samples: SAMPLES,
    runsDir: join(dir, "runs"),
    resultsReport: join(dir, "rules-results.md"),
    comparisonReport: join(dir, "rules-comparison.md"),
    now: () => new Date((tick += 60_000)),
    git: () => ({ commit: "abc123def456", dirty: false }),
    log: (line) => lines.push(line),
    sleep: async () => {},
  });
  return { dir, deps, lines, cleanup: () => rmSync(dir, { recursive: true, force: true }) };
}

test("a judge that flips one rule after the baseline is a regression, with the conversations, and fails the run", async () => {
  const { dir, deps, lines, cleanup } = workspace();
  try {
    expect(await main(["--set-baseline"], deps([judge(faithful)]))).toBe(0);
    const baselines = await readBaselines(join(dir, "runs"));
    expect(Object.keys(baselines)).toEqual(["scripted"]);

    const flipped: Answer = (conversationId, ruleId) =>
      ruleId === "GR-020" ? wrong(labelOf(conversationId, ruleId)) : labelOf(conversationId, ruleId);
    expect(await main([], deps([judge(flipped)]))).toBe(1);
    expect(lines.at(-1)).toContain("1 regression (GR-020)");

    const [baseline, latest] = await listRuns(join(dir, "runs"));
    const comparison = compareRuns(baseline!, latest!);
    expect(comparison.rules.map((item) => [item.ruleId, item.class])).toEqual([
      ["GR-019", "unchanged"],
      ["GR-020", "regression"],
      ["GR-021", "unchanged"],
    ]);
    const regressed = comparison.rules[1]!;
    expect(regressed).toMatchObject({ paired: 20, worse: 20, better: 0 });
    expect(regressed.changed.map((item) => item.conversationId)).toEqual(SAMPLES.map((sample) => sample.conversation.id));
    expect(comparison.context).toEqual([]);
    expect(latest!.meta).toMatchObject({ commit: "abc123def456", dirty: false, repeat: 1, samples: 20, planned: 60 });

    const report = await Bun.file(join(dir, "rules-comparison.md")).text();
    expect(report).toContain("| GR-020 Rule GR-020 | regression | 20/20 100%");
    expect(report).toContain("- SC-P01: label");
    expect(await main(["--compare", "--max-regressions", "1"], deps([]))).toBe(0);
    expect(await main(["--compare"], deps([]))).toBe(1);
  } finally {
    cleanup();
  }
});

test("with repeats, a rule whose answers change between repeats is unstable even when the majority stays right", async () => {
  const { dir, deps, cleanup } = workspace();
  try {
    await main(["--set-baseline", "--repeat", "3"], deps([judge(faithful)]));
    const wavering: Answer = (conversationId, ruleId, call) => {
      const label = labelOf(conversationId, ruleId);
      const shaky = ruleId === "GR-021" && Number(conversationId.slice(4)) <= 4;
      return shaky && call === 1 ? wrong(label) : label;
    };
    expect(await main(["--repeat", "3"], deps([judge(wavering)]))).toBe(0);
    const [baseline, latest] = await listRuns(join(dir, "runs"));
    const shaky = compareRuns(baseline!, latest!).rules.find((item) => item.ruleId === "GR-021")!;
    expect(shaky).toMatchObject({ class: "unstable", worse: 0, better: 0 });
    expect(shaky.latest.unstableShare).toBe(0.2);
    expect(latest!.records.find((item) => item.ruleId === "GR-021")!.answers).toHaveLength(3);
  } finally {
    cleanup();
  }
});

test("a changed rule text and a different judge model are flagged as reasons the agreement may move", async () => {
  const { dir, deps, cleanup } = workspace();
  try {
    await main(["--set-baseline"], deps([judge(faithful)]));
    const reworded = RULES.map((item) => (item.id === "GR-019" ? { ...item, question: `${item.question} Reworded.`, version: 2 } : item));
    await main([], deps([judge(faithful, "scripted-2")], reworded));
    const [baseline, latest] = await listRuns(join(dir, "runs"));
    const comparison = compareRuns(baseline!, latest!);
    expect(comparison.context).toEqual([{ setting: "judge model", baseline: "scripted-1", latest: "scripted-2" }]);
    expect(comparison.rules.filter((item) => item.ruleTextChanged).map((item) => item.ruleId)).toEqual(["GR-019"]);
    const report = await Bun.file(join(dir, "rules-comparison.md")).text();
    expect(report).toContain("Settings differ from the baseline");
    expect(report).toContain("- judge model: scripted-1 → scripted-2");
    expect(report).toContain("Rule text changed since the baseline: GR-019.");
    const results = await Bun.file(join(dir, "rules-results.md")).text();
    expect(results).toContain("abc123def456");
  } finally {
    cleanup();
  }
});

test("the sign test needs more than a handful of flips, and Wilson intervals stay within 0 and 1", () => {
  expect(signTail(4, 4)).toBeCloseTo(0.0625);
  expect(signTail(5, 5)).toBeCloseTo(0.03125);
  expect(signTail(6, 8)).toBeCloseTo(0.1445, 3);
  const all = wilson(20, 20)!;
  expect(all.high).toBe(1);
  expect(all.low).toBeCloseTo(0.839, 2);
  expect(wilson(0, 0)).toBeNull();
});

test("the Quality API lists stored runs, newest first, and each judge's latest run against its baseline", async () => {
  const { dir, deps, cleanup } = workspace();
  try {
    const empty = await handleQuality(new Request("http://localhost/api/quality/runs"), ["runs"], {
      store: createMemoryQualityStore(),
      judges: [],
      judgeRunsDir: join(dir, "runs"),
    });
    expect(await empty?.json()).toEqual({ runs: [], baselines: {}, comparisons: [] });

    await main(["--set-baseline"], deps([judge(faithful)]));
    await main([], deps([judge((conversationId, ruleId) => (ruleId === "GR-019" ? "kept" : labelOf(conversationId, ruleId)))]));
    const response = await handleQuality(new Request("http://localhost/api/quality/runs"), ["runs"], {
      store: createMemoryQualityStore(),
      judges: [],
      judgeRunsDir: join(dir, "runs"),
    });
    const view = (await response?.json()) as JudgeRunsView;
    expect(view.runs.map((run) => [run.isBaseline, run.all.compared, run.all.agreed])).toEqual([
      [false, 60, 47],
      [true, 60, 60],
    ]);
    expect(view.runs[0]?.meta).not.toHaveProperty("ruleHashes");
    expect(view.comparisons).toHaveLength(1);
    expect(view.comparisons[0]?.rules.find((item) => item.ruleId === "GR-019")).toMatchObject({ class: "regression", worse: 13 });
  } finally {
    cleanup();
  }
});
