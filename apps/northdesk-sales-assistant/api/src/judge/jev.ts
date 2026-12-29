import { z } from "zod";
import type {
  ChoiceAnswer,
  ChoiceDistribution,
  ChoiceQuestion,
  Judge,
  JudgeOptions,
  JudgeState,
} from "./types.ts";

export const DEFAULT_JEV_URL = "https://api.typesafe.ai/v1/systemone";

// Thresholds are tuned per model version, so the default is a pinned id, not `jev-latest`.
export const DEFAULT_JEV_MODEL = "jev-1.14.0";

const probability = z.number().min(0).max(1);
const noulAnswer = z.object({ noul: probability });
const choiceAnswer = z.object({
  choice: z.string(),
  probabilities: z.record(z.string(), probability),
});
const responseSchema = z.object({
  answers: z.record(z.string(), z.unknown()),
});

export type JevJudgeOptions = JudgeOptions & {
  apiKey: string | undefined;
  /** Full URL of a System One endpoint; gateways that resell Jev expose their own. */
  url?: string;
  model?: string;
  fetchImpl?: typeof fetch;
};

export function createJevJudge(options: JevJudgeOptions): Judge {
  const apiKey = options.apiKey?.trim();
  const url = options.url?.trim() || DEFAULT_JEV_URL;
  const model = options.model?.trim() || DEFAULT_JEV_MODEL;
  const timeoutMs = options.timeoutMs ?? 3000;
  const fetchImpl = options.fetchImpl ?? fetch;

  async function ask(
    id: string,
    question: Record<string, unknown>,
    state: JudgeState,
  ): Promise<unknown | null> {
    if (!apiKey) {
      options.onFailure?.({ questionId: id, reason: "no_api_key" });
      return null;
    }
    try {
      const response = await fetchImpl(url, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ state, model, questions: { [id]: question } }),
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (!response.ok) {
        options.onFailure?.({ questionId: id, reason: `http_${response.status}` });
        return null;
      }
      const parsed = responseSchema.safeParse(await response.json());
      const answer = parsed.success ? parsed.data.answers[id] : undefined;
      if (answer === undefined) {
        options.onFailure?.({ questionId: id, reason: "malformed_answer" });
        return null;
      }
      return answer;
    } catch (error) {
      const reason =
        error instanceof Error && error.name === "TimeoutError" ? "timeout" : "network_error";
      options.onFailure?.({ questionId: id, reason });
      return null;
    }
  }

  async function askChoice<Option extends string>(
    question: ChoiceQuestion<Option>,
  ): Promise<ChoiceDistribution<Option> | null> {
    const raw = await ask(
      question.id,
      { type: "choice", instructions: question.instructions, criteria: question.options },
      question.state,
    );
    const parsed = choiceAnswer.safeParse(raw);
    const chosen = parsed.success ? parsed.data.choice : undefined;
    const chance = chosen === undefined ? undefined : parsed.data?.probabilities[chosen];
    if (chosen === undefined || chance === undefined || !(chosen in question.options)) {
      if (raw !== null) {
        options.onFailure?.({ questionId: question.id, reason: "malformed_answer" });
      }
      return null;
    }
    const probabilities: Partial<Record<Option, number>> = {};
    for (const [option, probability] of Object.entries(parsed.data?.probabilities ?? {})) {
      if (option in question.options) probabilities[option as Option] = probability;
    }
    return { option: chosen as Option, probability: chance, probabilities };
  }

  return {
    provider: "jev",
    model,
    async noul(question) {
      const raw = await ask(
        question.id,
        { type: "noul", instructions: question.instructions },
        question.state,
      );
      const parsed = noulAnswer.safeParse(raw);
      if (raw !== null && !parsed.success) {
        options.onFailure?.({ questionId: question.id, reason: "malformed_answer" });
      }
      return parsed.success ? parsed.data.noul : null;
    },
    async choice<Option extends string>(
      question: ChoiceQuestion<Option>,
    ): Promise<ChoiceAnswer<Option> | null> {
      const answer = await askChoice(question);
      return answer && { option: answer.option, probability: answer.probability };
    },
    choiceDistribution: askChoice,
  };
}
