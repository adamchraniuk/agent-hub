export type JudgeState = Record<string, unknown>;

export type NoulQuestion = {
  id: string;
  instructions: string;
  state: JudgeState;
};

export type ChoiceQuestion<Option extends string = string> = {
  id: string;
  instructions: string;
  options: Record<Option, string>;
  state: JudgeState;
};

export type ChoiceAnswer<Option extends string = string> = {
  option: Option;
  probability: number;
};

/** A `choice` answer with the probability the judge gave every option, not only the chosen one. */
export type ChoiceDistribution<Option extends string = string> = ChoiceAnswer<Option> & {
  probabilities: Partial<Record<Option, number>>;
};

export type JudgeFailure = {
  questionId: string;
  reason: string;
};

/**
 * Every method resolves to `null` when the judge could not answer (timeout,
 * HTTP error, missing key, malformed answer). Callers must treat `null` as
 * "not judged" and take the safe path; a judge never has a default decision.
 */
export interface Judge {
  readonly provider: string;
  readonly model: string;
  noul(question: NoulQuestion): Promise<number | null>;
  choice<Option extends string>(
    question: ChoiceQuestion<Option>,
  ): Promise<ChoiceAnswer<Option> | null>;
  /**
   * The same question as `choice`, answered with every option's probability. Optional because only
   * a judge that scores all options at once (Jev) has them; callers fall back to `choice`.
   */
  choiceDistribution?<Option extends string>(
    question: ChoiceQuestion<Option>,
  ): Promise<ChoiceDistribution<Option> | null>;
}

export type JudgeOptions = {
  timeoutMs?: number;
  onFailure?: (failure: JudgeFailure) => void;
};
