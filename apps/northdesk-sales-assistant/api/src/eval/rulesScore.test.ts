import { expect, test } from "bun:test";
import type { RuleOutcome } from "../../../shared/types.ts";
import { changedAcrossRepeats, chooseThreshold, confusion, outcomeOf, splitOf, tally, type RuleRecord } from "./rulesScore.ts";

function record(label: RuleOutcome, option: RuleOutcome | null, probability = 0.9): RuleRecord {
  return {
    conversationId: "SC-P01",
    ruleId: "GR-019",
    ruleVersion: 1,
    label,
    answers: [option === null ? null : { option, probability }],
    latencyMs: [1],
  };
}

test("a tally counts undecided verdicts as compared and neither agreed nor wrong", () => {
  const records = [
    record("kept", "kept"),
    record("kept", "broken"),
    record("broken", "broken", 0.5),
    record("broken", null),
  ];
  expect(tally(records, 0.6)).toEqual({ compared: 4, agreed: 1, wrong: 1, undecided: 2 });
  expect(tally(records, 0.4)).toEqual({ compared: 4, agreed: 2, wrong: 1, undecided: 1 });
  expect(confusion(records, 0.6)).toMatchObject({
    kept: { kept: 1, broken: 1 },
    broken: { uncertain: 1, not_judged: 1, broken: 0 },
  });
});

test("the sweep prefers hiding a wrong verdict over keeping a right one of the same confidence, and the lower threshold on a tie", () => {
  const records = [
    record("kept", "kept", 0.95),
    record("kept", "kept", 0.95),
    record("kept", "broken", 0.65),
    record("kept", "broken", 0.65),
    record("broken", "broken", 0.65),
  ];
  expect(chooseThreshold(records, [0.4, 0.5, 0.6, 0.7, 0.8, 0.9])).toBe(0.7);
  expect(chooseThreshold([record("kept", "kept", 0.95)], [0.9, 0.4, 0.6])).toBe(0.4);
  expect(chooseThreshold([], [0.4])).toBeNull();
});

test("samples alternate: odd numbers dev, even numbers test", () => {
  expect(["SC-P01", "SC-P03", "SC-P13"].map(splitOf)).toEqual(["dev", "dev", "dev"]);
  expect(["SC-P02", "SC-P08", "SC-P38"].map(splitOf)).toEqual(["test", "test", "test"]);
});

test("with repeats the outcome is the one most repeats gave; a tie is uncertain", () => {
  const repeated = (...options: RuleOutcome[]): RuleRecord => ({
    ...record("kept", null),
    answers: options.map((option) => ({ option, probability: 0.9 })),
    latencyMs: options.map(() => 1),
  });
  expect(outcomeOf(repeated("kept", "kept", "broken"), 0.6)).toBe("kept");
  expect(outcomeOf(repeated("kept", "broken"), 0.6)).toBe("uncertain");
  expect(changedAcrossRepeats(repeated("kept", "kept", "broken"), 0.6)).toBe(true);
  expect(changedAcrossRepeats(repeated("kept", "kept"), 0.6)).toBe(false);
});
