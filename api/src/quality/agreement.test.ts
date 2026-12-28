import { expect, test } from "bun:test";
import type { Evaluation, RuleLabel, RuleOutcome, RuleVerdict } from "../../../shared/types.ts";
import { computeAgreement } from "./agreement.ts";

const JEV = { provider: "jev", model: "jev-1" };
const MODEL = { provider: "model", model: "google:x" };

let counter = 0;
function evaluation(
  conversationId: string,
  judge: Evaluation["judge"],
  judgedAt: string,
  verdicts: [ruleId: string, outcome: RuleVerdict["outcome"], version?: number][],
): Evaluation {
  counter += 1;
  return {
    id: `EV-${counter}`,
    conversationId,
    judge,
    threshold: 0.6,
    judgedAt,
    verdicts: verdicts.map(([ruleId, outcome, version = 1]) => ({
      ruleId,
      ruleVersion: version,
      outcome,
      probability: outcome === "not_judged" ? null : 0.9,
      latencyMs: 1,
    })),
    score: null,
  };
}

function label(conversationId: string, ruleId: string, value: RuleOutcome, version = 1): RuleLabel {
  return {
    conversationId,
    ruleId,
    ruleVersion: version,
    label: value,
    source: "reviewer",
    labelledAt: "2026-12-16T00:00:00.000Z",
  };
}

test("agreement counts equal verdicts, and undecided ones as compared but never agreed", () => {
  const rows = computeAgreement(
    [
      evaluation("c1", JEV, "2026-12-16T10:00:00.000Z", [["r1", "kept"], ["r2", "broken"]]),
      evaluation("c2", JEV, "2026-12-16T10:01:00.000Z", [["r1", "broken"], ["r2", "uncertain"]]),
      evaluation("c3", JEV, "2026-12-16T10:02:00.000Z", [["r1", "not_judged"], ["r2", "not_applicable"]]),
    ],
    [
      label("c1", "r1", "kept"),
      label("c2", "r1", "kept"),
      label("c3", "r1", "kept"),
      label("c1", "r2", "broken"),
      label("c2", "r2", "broken"),
      label("c3", "r2", "not_applicable"),
    ],
  );
  expect(rows).toEqual([
    { judge: JEV, ruleId: "r1", ruleVersion: 1, compared: 3, agreed: 1, undecided: 1 },
    { judge: JEV, ruleId: "r2", ruleVersion: 1, compared: 3, agreed: 2, undecided: 1 },
  ]);
});

test("the latest evaluation by a judge wins, and each judge gets its own rows", () => {
  const rows = computeAgreement(
    [
      evaluation("c1", JEV, "2026-12-16T10:00:00.000Z", [["r1", "broken"]]),
      evaluation("c1", JEV, "2026-12-16T11:00:00.000Z", [["r1", "kept"]]),
      evaluation("c1", MODEL, "2026-12-16T12:00:00.000Z", [["r1", "broken"]]),
    ],
    [label("c1", "r1", "kept")],
  );
  expect(rows).toEqual([
    { judge: JEV, ruleId: "r1", ruleVersion: 1, compared: 1, agreed: 1, undecided: 0 },
    { judge: MODEL, ruleId: "r1", ruleVersion: 1, compared: 1, agreed: 0, undecided: 0 },
  ]);
});

test("a verdict on another version of the rule is not compared; an older evaluation of the right version is", () => {
  const labels = [label("c1", "r1", "kept", 1)];
  expect(
    computeAgreement([evaluation("c1", JEV, "2026-12-16T10:00:00.000Z", [["r1", "kept", 2]])], labels),
  ).toEqual([]);
  expect(
    computeAgreement(
      [
        evaluation("c1", JEV, "2026-12-16T09:00:00.000Z", [["r1", "kept", 1]]),
        evaluation("c1", JEV, "2026-12-16T10:00:00.000Z", [["r1", "broken", 2]]),
      ],
      labels,
    ),
  ).toEqual([{ judge: JEV, ruleId: "r1", ruleVersion: 1, compared: 1, agreed: 1, undecided: 0 }]);
});

test("a label without an evaluation and an evaluation without a label give no row", () => {
  expect(
    computeAgreement(
      [evaluation("c1", JEV, "2026-12-16T10:00:00.000Z", [["r1", "kept"]])],
      [label("c2", "r1", "kept"), label("c1", "r2", "kept")],
    ),
  ).toEqual([]);
});
