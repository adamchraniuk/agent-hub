import type { RulesRun } from "./rulesRun.ts";
import type {
  ChangedQuestion,
  ContextChange,
  Interval,
  RuleClass,
  RuleComparison,
  RulesRunMeta,
  RunComparison,
  Side,
} from "./rulesTypes.ts";

export type { ChangedQuestion, ContextChange, Interval, RuleClass, RuleComparison, RunComparison } from "./rulesTypes.ts";
import { changedAcrossRepeats, outcomeOf, type Outcome, type RuleRecord } from "./rulesScore.ts";

/**
 * Both runs judge the same sample conversations, so each question is a pair: right in the baseline
 * or not, right in the new run or not. Only the discordant pairs say anything about a change, and
 * with a few dozen conversations per rule the exact sign test on them (McNemar's exact test) is the
 * honest one: a rule is a regression when the questions that got worse outnumber those that got
 * better with a one-sided p at or below this level. Wilson intervals are reported next to each
 * agreement for reading, not for deciding: two overlapping intervals can still hide a paired change.
 */
export const SIGNIFICANCE = 0.05;

/** With repeats, a rule is unstable when more than this share of its questions changed outcome between them. */
export const UNSTABLE_SHARE = 0.1;



/** The 95% Wilson score interval of a proportion; it stays inside 0..1 and is usable at small n. */
export function wilson(successes: number, n: number, z = 1.96): Interval | null {
  if (n === 0) return null;
  const p = successes / n;
  const z2 = z * z;
  const centre = (p + z2 / (2 * n)) / (1 + z2 / n);
  const half = (z / (1 + z2 / n)) * Math.sqrt((p * (1 - p)) / n + z2 / (4 * n * n));
  return { low: Math.max(0, centre - half), high: Math.min(1, centre + half) };
}

/** P(X >= k) for X ~ Binomial(n, 0.5). */
export function signTail(k: number, n: number): number {
  if (n === 0) return 1;
  let term = 0.5 ** n;
  let tail = k <= 0 ? term : 0;
  for (let i = 1; i <= n; i += 1) {
    term = (term * (n - i + 1)) / i;
    if (i >= k) tail += term;
  }
  return Math.min(1, tail);
}






const key = (record: RuleRecord) => `${record.conversationId}\u0000${record.ruleId}`;
const undecided = (outcome: Outcome) => outcome === "uncertain" || outcome === "not_judged";

function side(pairs: { record: RuleRecord; outcome: Outcome }[]): Side {
  const agreed = pairs.filter((pair) => pair.outcome === pair.record.label).length;
  const unsure = pairs.filter((pair) => undecided(pair.outcome)).length;
  return {
    compared: pairs.length,
    agreed,
    wrong: pairs.length - agreed - unsure,
    undecided: unsure,
    agreement: pairs.length === 0 ? null : agreed / pairs.length,
    interval: wilson(agreed, pairs.length),
  };
}

function contextOf(meta: RulesRunMeta): Record<string, string> {
  return {
    "questions version": meta.questionsVersion,
    "judge prompt": meta.judgePromptHash ?? "not recorded",
    "judge provider": meta.judge.provider,
    "judge model": meta.judge.model,
    threshold: String(meta.threshold),
    "rule examples": meta.examples ? "shown" : "left out",
    "sample conversations and labels": meta.samplesHash,
  };
}

export function compareRuns(baseline: RulesRun, latest: RulesRun): RunComparison {
  const before = contextOf(baseline.meta);
  const after = contextOf(latest.meta);
  const context = Object.keys(before).flatMap((setting) =>
    before[setting] === after[setting] ? [] : [{ setting, baseline: before[setting]!, latest: after[setting]! }],
  );

  const baselineRecords = new Map(baseline.records.map((record) => [key(record), record]));
  const ruleIds = [...new Set([...baseline.records, ...latest.records].map((record) => record.ruleId))].sort();
  const rules = ruleIds.map((ruleId): RuleComparison => {
    const pairs = latest.records
      .filter((record) => record.ruleId === ruleId && baselineRecords.has(key(record)))
      .map((record) => {
        const old = baselineRecords.get(key(record))!;
        return {
          old: { record: old, outcome: outcomeOf(old, baseline.meta.threshold) },
          now: { record, outcome: outcomeOf(record, latest.meta.threshold) },
        };
      });
    const changed: ChangedQuestion[] = pairs.flatMap(({ old, now }) => {
      const wasRight = old.outcome === old.record.label;
      const isRight = now.outcome === now.record.label;
      if (wasRight === isRight) return [];
      return [
        {
          conversationId: now.record.conversationId,
          label: now.record.label,
          baseline: old.outcome,
          latest: now.outcome,
          direction: isRight ? "better" : "worse",
        },
      ];
    });
    const worse = changed.filter((item) => item.direction === "worse").length;
    const better = changed.length - worse;
    const repeats = latest.meta.repeat >= 2;
    const unstableShare =
      repeats && pairs.length > 0
        ? pairs.filter(({ now }) => changedAcrossRepeats(now.record, latest.meta.threshold)).length / pairs.length
        : null;
    const pValue = changed.length === 0 ? null : signTail(Math.max(worse, better), changed.length);
    const significant = pValue !== null && pValue <= SIGNIFICANCE;
    const oldHash = baseline.meta.ruleHashes[ruleId];
    const newHash = latest.meta.ruleHashes[ruleId];
    let ruleClass: RuleClass = "unchanged";
    if (pairs.length === 0) ruleClass = "not_compared";
    else if (significant && worse > better) ruleClass = "regression";
    else if (unstableShare !== null && unstableShare > UNSTABLE_SHARE) ruleClass = "unstable";
    else if (significant && better > worse) ruleClass = "improved";
    return {
      ruleId,
      class: ruleClass,
      paired: pairs.length,
      baseline: side(pairs.map((pair) => pair.old)),
      latest: { ...side(pairs.map((pair) => pair.now)), unstableShare },
      worse,
      better,
      pValue,
      ruleTextChanged: oldHash?.hash !== newHash?.hash || oldHash?.version !== newHash?.version,
      changed,
    };
  });
  return {
    baselineId: baseline.meta.id,
    latestId: latest.meta.id,
    context,
    rules,
    regressions: rules.filter((rule) => rule.class === "regression").length,
  };
}

const percent = (value: number | null) => (value === null ? "n/a" : `${Math.round(value * 100)}%`);
const interval = (value: Interval | null) => (value === null ? "" : ` (${percent(value.low)}–${percent(value.high)})`);

export function comparisonMarkdown(comparison: RunComparison, titles: Map<string, string> = new Map()): string {
  const lines = [
    "# Golden-rule judge: latest run against the baseline",
    "",
    `Generated by \`bun run eval:rules\`. Baseline \`${comparison.baselineId}\`, latest \`${comparison.latestId}\`.`,
    "",
    `A rule is a **regression** when, over the sample conversations both runs judged, the questions it now gets wrong or leaves undecided outnumber those it now gets right, with a one-sided exact sign test (McNemar) at p ≤ ${SIGNIFICANCE}; **improved** is the same the other way. **Unstable**: with \`--repeat\`, more than ${UNSTABLE_SHARE * 100}% of its questions changed outcome between repeats. Agreement is shown with its 95% Wilson interval.`,
    "",
  ];
  if (comparison.context.length > 0) {
    lines.push("**Settings differ from the baseline, so a change in agreement is expected:**", "");
    for (const change of comparison.context) {
      lines.push(`- ${change.setting}: ${change.baseline} → ${change.latest}`);
    }
    lines.push("");
  }
  const textChanged = comparison.rules.filter((rule) => rule.ruleTextChanged);
  if (textChanged.length > 0) {
    lines.push(`Rule text changed since the baseline: ${textChanged.map((rule) => rule.ruleId).join(", ")}.`, "");
  }
  lines.push(
    `**${comparison.regressions} ${comparison.regressions === 1 ? "regression" : "regressions"}.**`,
    "",
    "| Rule | Class | Baseline agreement | Latest agreement | Wrong (baseline → latest) | Undecided | Worse / better | p | Changed between repeats |",
    "|---|---|---|---|---|---|---|---|---|",
  );
  for (const rule of comparison.rules) {
    const title = titles.get(rule.ruleId);
    const cells = [
        `${rule.ruleId}${title ? ` ${title}` : ""}${rule.ruleTextChanged ? " (text changed)" : ""}`,
        rule.class,
        `${rule.baseline.agreed}/${rule.baseline.compared} ${percent(rule.baseline.agreement)}${interval(rule.baseline.interval)}`,
        `${rule.latest.agreed}/${rule.latest.compared} ${percent(rule.latest.agreement)}${interval(rule.latest.interval)}`,
        `${rule.baseline.wrong} → ${rule.latest.wrong}`,
        `${rule.baseline.undecided} → ${rule.latest.undecided}`,
        `${rule.worse} / ${rule.better}`,
        rule.pValue === null ? "–" : rule.pValue.toFixed(3),
        rule.latest.unstableShare === null ? "–" : percent(rule.latest.unstableShare),
    ];
    lines.push(`| ${cells.join(" | ")} |`);
  }
  const changed = comparison.rules.filter((rule) => rule.changed.length > 0);
  if (changed.length > 0) {
    lines.push("", "## Conversations whose verdict changed against the label", "");
    for (const rule of changed) {
      lines.push(`### ${rule.ruleId}${titles.get(rule.ruleId) ? ` ${titles.get(rule.ruleId)}` : ""}`, "");
      for (const item of rule.changed) {
        lines.push(
          `- ${item.conversationId}: label ${item.label}, baseline ${item.baseline}, latest ${item.latest} (${item.direction})`,
        );
      }
      lines.push("");
    }
  }
  return `${lines.join("\n").trimEnd()}\n`;
}
