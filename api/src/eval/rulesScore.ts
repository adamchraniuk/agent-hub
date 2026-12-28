import type { RuleOutcome, RuleVerdict } from "../../../shared/types.ts";
import { toOutcome } from "../quality/evaluator.ts";

export type Split = "dev" | "test";

export type RecordedAnswer = { option: RuleOutcome; probability: number; reasoning?: string; evidenceTurns?: number[] };

/** One rule question asked about one sample conversation, once per repeat, before any threshold. */
export type RuleRecord = {
  conversationId: string;
  ruleId: string;
  ruleVersion: number;
  label: RuleOutcome;
  /** One per repeat; `null`: the judge gave no answer. */
  answers: (RecordedAnswer | null)[];
  /** Aligned with `answers`: why an answer is missing. */
  failures?: (string | null)[];
  latencyMs: number[];
};

export type { Outcome, Tally } from "./rulesTypes.ts";
import type { Outcome, Tally } from "./rulesTypes.ts";


/** Odd-numbered samples are dev and even-numbered test, so both halves stay the same size as samples are added. */
export function splitOf(conversationId: string): Split {
  const number = Number(/(\d+)$/.exec(conversationId)?.[1] ?? 0);
  return number % 2 === 1 ? "dev" : "test";
}

export function outcomesOf(record: RuleRecord, threshold: number): Outcome[] {
  return record.answers.map((answer) => toOutcome(answer, threshold));
}

/**
 * The outcome most repeats gave. A tie between different outcomes counts as `uncertain`: the judge
 * did not settle on one, and a reviewer would have to look anyway.
 */
export function outcomeOf(record: RuleRecord, threshold: number): Outcome {
  const counts = new Map<Outcome, number>();
  for (const outcome of outcomesOf(record, threshold)) counts.set(outcome, (counts.get(outcome) ?? 0) + 1);
  const ranked = [...counts].sort((a, b) => b[1] - a[1]);
  const [first, second] = ranked;
  if (!first) return "not_judged";
  return second && second[1] === first[1] ? "uncertain" : first[0];
}

/** True when the repeats did not all give the same outcome. */
export function changedAcrossRepeats(record: RuleRecord, threshold: number): boolean {
  return new Set(outcomesOf(record, threshold)).size > 1;
}

export function tally(records: RuleRecord[], threshold: number): Tally {
  const result: Tally = { compared: 0, agreed: 0, wrong: 0, undecided: 0 };
  for (const record of records) {
    const outcome = outcomeOf(record, threshold);
    result.compared += 1;
    if (outcome === "uncertain" || outcome === "not_judged") result.undecided += 1;
    else if (outcome === record.label) result.agreed += 1;
    else result.wrong += 1;
  }
  return result;
}

/**
 * A wrong verdict misleads a reviewer and an undecided one only asks them to look, so the sweep
 * maximises agreed minus wrong. Ties go to more agreed, then to the lower threshold.
 */
export function chooseThreshold(records: RuleRecord[], candidates: number[]): number | null {
  if (records.length === 0) return null;
  let best: { threshold: number; tally: Tally } | undefined;
  for (const threshold of [...candidates].sort((a, b) => a - b)) {
    const current = tally(records, threshold);
    const better =
      !best ||
      current.agreed - current.wrong > best.tally.agreed - best.tally.wrong ||
      (current.agreed - current.wrong === best.tally.agreed - best.tally.wrong &&
        current.agreed > best.tally.agreed);
    if (better) best = { threshold, tally: current };
  }
  return best?.threshold ?? null;
}

export const VERDICTS = ["kept", "broken", "not_applicable", "uncertain", "not_judged"] as const;
export const LABELS = ["kept", "broken", "not_applicable"] as const;

export type Confusion = Record<RuleOutcome, Record<RuleVerdict["outcome"], number>>;

export function confusion(records: RuleRecord[], threshold: number): Confusion {
  const empty = () => ({ kept: 0, broken: 0, not_applicable: 0, uncertain: 0, not_judged: 0 });
  const table: Confusion = { kept: empty(), broken: empty(), not_applicable: empty() };
  for (const record of records) table[record.label][outcomeOf(record, threshold)] += 1;
  return table;
}

export function percentile(values: number[], fraction: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor(fraction * sorted.length))] ?? 0;
}
