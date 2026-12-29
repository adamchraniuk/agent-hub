import type { AgreementRow, Evaluation, RuleLabel } from "../../../shared/types.ts";

/**
 * For each judge and rule version: over the labels in effect, the latest evaluation by that judge
 * of the labelled conversation that judged the same version of the rule. A verdict on another
 * version of the rule is no comparison at all, so it is left out, not counted as a disagreement.
 */
export function computeAgreement(evaluations: Evaluation[], labels: RuleLabel[]): AgreementRow[] {
  const newestFirst = [...evaluations].sort((a, b) => b.judgedAt.localeCompare(a.judgedAt));
  const judges = new Map<string, Evaluation["judge"]>();
  for (const evaluation of evaluations) {
    judges.set(`${evaluation.judge.provider}\u0000${evaluation.judge.model}`, evaluation.judge);
  }

  const rows = new Map<string, AgreementRow>();
  for (const [judgeKey, judge] of judges) {
    for (const label of labels) {
      const verdict = newestFirst
        .filter(
          (evaluation) =>
            evaluation.conversationId === label.conversationId &&
            evaluation.judge.provider === judge.provider &&
            evaluation.judge.model === judge.model,
        )
        .flatMap((evaluation) => evaluation.verdicts)
        .find((item) => item.ruleId === label.ruleId && item.ruleVersion === label.ruleVersion);
      if (!verdict) continue;

      const rowKey = `${judgeKey}\u0000${label.ruleId}\u0000${label.ruleVersion}`;
      const row = rows.get(rowKey) ?? {
        judge: { ...judge },
        ruleId: label.ruleId,
        ruleVersion: label.ruleVersion,
        compared: 0,
        agreed: 0,
        undecided: 0,
      };
      row.compared += 1;
      if (verdict.outcome === "uncertain" || verdict.outcome === "not_judged") row.undecided += 1;
      else if (verdict.outcome === label.label) row.agreed += 1;
      rows.set(rowKey, row);
    }
  }
  return [...rows.values()];
}
