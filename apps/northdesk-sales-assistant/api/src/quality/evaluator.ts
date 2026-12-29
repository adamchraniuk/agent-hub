import type { Conversation, Evaluation, GoldenRule, RuleVerdict } from "../../../shared/types.ts";
import { buildRuleQuestion, type RuleQuestion } from "./judgePrompt.ts";
import type { RuleAnswer, RuleJudge } from "./ruleJudge.ts";

export const RULE_CONCURRENCY = 4;

export async function mapLimit<Item, Result>(
  items: Item[],
  limit: number,
  run: (item: Item, index: number) => Promise<Result>,
): Promise<Result[]> {
  const results = new Array<Result>(items.length);
  let next = 0;
  async function worker() {
    while (next < items.length) {
      const index = next;
      next += 1;
      results[index] = await run(items[index] as Item, index);
    }
  }
  await Promise.all(Array.from({ length: Math.max(1, Math.min(limit, items.length)) }, worker));
  return results;
}

export function toOutcome(answer: RuleAnswer | null, threshold: number): RuleVerdict["outcome"] {
  if (answer === null) return "not_judged";
  return answer.probability < threshold ? "uncertain" : answer.option;
}

export function scoreOf(verdicts: Pick<RuleVerdict, "outcome">[]): number | null {
  const kept = verdicts.filter((verdict) => verdict.outcome === "kept").length;
  const broken = verdicts.filter((verdict) => verdict.outcome === "broken").length;
  return kept + broken === 0 ? null : kept / (kept + broken);
}

export function rulesFor(conversation: Conversation, rules: GoldenRule[]): GoldenRule[] {
  return rules.filter((rule) => rule.kind === conversation.kind && rule.status === "active");
}

/** Evidence only illustrates a verdict; whatever happens while asking for it, the verdict stands. */
async function askEvidence(
  judge: RuleJudge,
  question: RuleQuestion,
  verdict: "kept" | "broken",
): Promise<number[] | undefined> {
  if (!judge.evidence) return undefined;
  try {
    return (await judge.evidence(question, verdict)) ?? undefined;
  } catch {
    return undefined;
  }
}

export type EvaluateOptions = {
  conversation: Conversation;
  /** All rules; only the active ones of the conversation's kind are judged. */
  rules: GoldenRule[];
  judge: RuleJudge;
  threshold: number;
  concurrency?: number;
  /** `false` leaves the rules' examples out of the questions, to measure what they contribute. */
  examples?: boolean;
  today?: () => Date;
  now?: () => number;
};

export async function evaluateConversation(options: EvaluateOptions): Promise<Omit<Evaluation, "id">> {
  const { conversation, judge, threshold } = options;
  const now = options.now ?? (() => performance.now());
  const verdicts = await mapLimit(
    rulesFor(conversation, options.rules),
    options.concurrency ?? RULE_CONCURRENCY,
    async (rule): Promise<RuleVerdict> => {
      const question = buildRuleQuestion(rule, conversation, { examples: options.examples });
      const startedAt = now();
      const answer = await judge.judge(question);
      const latencyMs = Math.round(now() - startedAt);
      const outcome = toOutcome(answer, threshold);
      const evidenceTurns =
        outcome === "kept" || outcome === "broken"
          ? (answer?.evidenceTurns ?? (await askEvidence(judge, question, outcome)))
          : undefined;
      return {
        ruleId: rule.id,
        ruleVersion: rule.version,
        outcome,
        probability: answer?.probability ?? null,
        ...(answer?.reasoning ? { reasoning: answer.reasoning } : {}),
        ...(evidenceTurns?.length ? { evidenceTurns } : {}),
        latencyMs,
      };
    },
  );
  return {
    conversationId: conversation.id,
    judge: { provider: judge.provider, model: judge.model },
    threshold,
    judgedAt: (options.today ?? (() => new Date()))().toISOString(),
    verdicts,
    score: scoreOf(verdicts),
  };
}
