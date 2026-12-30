import { generateText, Output, type LanguageModel } from "ai";
import { asUsage } from "model-usage";
import { z } from "zod";
import type { RuleOutcome } from "../../../shared/types.ts";
import { createJevJudge, type Judge, type JudgeFailure } from "../judge/index.ts";
import { places } from "../core/places.ts";
import { resolveModel } from "../llm.ts";
import { evidenceCandidates, evidenceOptions, evidenceTurns, pickEvidence } from "./evidence.ts";
import {
  evidenceInstructions,
  jevInstructions,
  modelPrompt,
  RULE_JUDGE_SYSTEM,
  type RuleQuestion,
} from "./judgePrompt.ts";

export type RuleAnswer = {
  option: RuleOutcome;
  probability: number;
  reasoning?: string;
  /** Turns the judge named while deciding; only a judge that writes its reasoning does. */
  evidenceTurns?: number[];
};

/** Like `Judge`: `null` means "not judged" and never stands for a verdict. */
export interface RuleJudge {
  readonly provider: string;
  readonly model: string;
  judge(question: RuleQuestion): Promise<RuleAnswer | null>;
  /**
   * A second question, for a judge that cannot name turns while deciding: which turns show the
   * verdict. `null` when it gave no usable answer; the verdict stands either way.
   */
  evidence?(question: RuleQuestion, verdict: "kept" | "broken"): Promise<number[] | null>;
}

/** For a judge that answers `choice` questions and cannot explain itself: Jev, and the scripted judge in tests. */
export function createChoiceRuleJudge(judge: Judge): RuleJudge {
  return {
    provider: judge.provider,
    model: judge.model,
    judge: (question) =>
      judge.choice({
        id: question.id,
        instructions: jevInstructions(question),
        options: question.options,
        state: question.state,
      }),
    async evidence(question, verdict) {
      const candidates = evidenceCandidates(question.state);
      if (!candidates || candidates.length === 0) return null;
      const evidenceQuestion = {
        id: `${question.id}-evidence`,
        instructions: evidenceInstructions(question, verdict),
        options: evidenceOptions(candidates),
        state: question.state,
      };
      const answer = judge.choiceDistribution
        ? await judge.choiceDistribution(evidenceQuestion)
        : await judge.choice(evidenceQuestion);
      if (!answer) return null;
      const turns = pickEvidence(answer, question.state.turns.length);
      return turns.length > 0 ? turns : null;
    },
  };
}

// Field names sort in the order they must be written: a provider that emits properties
// alphabetically would otherwise put the probability before the reasoning it should follow from.
// That is why the turns are `supporting_turns` and not `evidence_turns`.
const answerSchema = z.object({
  reasoning: z.string(),
  supporting_turns: z.array(z.number()),
  verdict: z.enum(["kept", "broken", "not_applicable"]),
  verdict_probability: z.number().min(0).max(1),
});

/** A rate limit or an overloaded provider says nothing about the conversation, so callers may retry these two and no others. */
export function unavailability(error: unknown): "rate_limited" | "provider_unavailable" | undefined {
  for (let current: unknown = error, depth = 0; current && depth < 4; depth += 1) {
    const { statusCode, message, cause, lastError } = current as Record<string, unknown>;
    const text = typeof message === "string" ? message : "";
    if (statusCode === 429 || /rate limit|quota|resource[_ ]exhausted|too many requests/i.test(text)) {
      return "rate_limited";
    }
    if (statusCode === 503 || /overloaded|high demand|unavailable/i.test(text)) return "provider_unavailable";
    current = lastError ?? cause;
  }
  return undefined;
}

export type ModelRuleJudgeOptions = {
  model: LanguageModel;
  modelId: string;
  timeoutMs?: number;
  onFailure?: (failure: JudgeFailure) => void;
};

export function createModelRuleJudge(options: ModelRuleJudgeOptions): RuleJudge {
  const timeoutMs = options.timeoutMs ?? 30_000;
  return {
    provider: "model",
    model: options.modelId,
    async judge(question) {
      try {
        const result = await asUsage({ purpose: "judge" }, () => places.run(() => generateText({
          model: options.model,
          system: RULE_JUDGE_SYSTEM,
          prompt: modelPrompt(question),
          output: Output.object({ schema: answerSchema }),
          abortSignal: AbortSignal.timeout(timeoutMs),
        })));
        const answer = result.output;
        const turns = evidenceTurns(answer.supporting_turns, question.state.turns.length);
        return {
          option: answer.verdict,
          probability: answer.verdict_probability,
          reasoning: answer.reasoning,
          ...(turns.length > 0 ? { evidenceTurns: turns } : {}),
        };
      } catch (error) {
        const reason =
          error instanceof Error && error.name === "TimeoutError"
            ? "timeout"
            : (unavailability(error) ?? "model_error");
        options.onFailure?.({ questionId: question.id, reason });
        return null;
      }
    },
  };
}

type Env = Record<string, string | undefined>;

// A whole conversation with tool results is a large state, so Jev gets longer than its default timeout.
const JEV_RULE_TIMEOUT_MS = 20_000;

/** One rule judge per provider that the environment can run. */
export function createRuleJudges(
  env: Env,
  onFailure?: (failure: JudgeFailure) => void,
): RuleJudge[] {
  const judges: RuleJudge[] = [];
  if (env.JEV_API_KEY?.trim()) {
    judges.push(
      createChoiceRuleJudge(
        createJevJudge({
          apiKey: env.JEV_API_KEY,
          url: env.JEV_URL,
          model: env.JEV_MODEL,
          timeoutMs: JEV_RULE_TIMEOUT_MS,
          onFailure,
        }),
      ),
    );
  }
  const resolved = resolveModel(env.JUDGE_MODEL, "JUDGE_MODEL", env);
  if (resolved.ok) {
    judges.push(createModelRuleJudge({ model: resolved.model, modelId: resolved.spec, onFailure }));
  }
  return judges;
}

/** `requested`, else `JUDGE_PROVIDER` when that judge is available, else the first available one. */
export function pickRuleJudge(
  judges: RuleJudge[],
  requested: string | undefined,
  preferred: string | undefined,
): RuleJudge | undefined {
  if (requested) return judges.find((judge) => judge.provider === requested);
  return judges.find((judge) => judge.provider === preferred) ?? judges[0];
}

// Starting values, not measured on the current rules and samples: replace them with what the dev sweep
// of `bun run eval:rules` chooses once a run is stored.
export const RULE_THRESHOLDS: Record<string, number> = { jev: 0.5, model: 0.6 };
export const DEFAULT_RULE_THRESHOLD = 0.6;

export function ruleThreshold(provider: string): number {
  return RULE_THRESHOLDS[provider] ?? DEFAULT_RULE_THRESHOLD;
}
