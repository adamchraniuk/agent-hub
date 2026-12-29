import type { Conversation, ConversationHead, ConversationSummary, Evaluation, RuleLabel } from "../../../shared/types.ts";

export const headOf = ({ id, kind, title, startedAt, source, mark, turns }: Conversation): ConversationHead => ({
  id,
  kind,
  title,
  startedAt,
  source,
  ...(mark && { mark }),
  turns: turns.length,
});

/** `evaluations`: oldest first. */
export function summarize(head: ConversationHead, evaluations: Evaluation[] = [], labels: RuleLabel[] = []): ConversationSummary {
  const latest = evaluations.at(-1);
  return {
    ...head,
    labels: labels.length,
    ...(latest && {
      latestEvaluation: {
        id: latest.id,
        judge: latest.judge,
        judgedAt: latest.judgedAt,
        score: latest.score,
        broken: latest.verdicts.filter((verdict) => verdict.outcome === "broken").length,
      },
    }),
  };
}
