import type { ChoiceAnswer, ChoiceDistribution, ChoiceQuestion, Judge, NoulQuestion } from "./types.ts";

export type ScriptedAnswers = {
  noul?: (question: NoulQuestion) => number | null;
  choice?: (question: ChoiceQuestion) => ChoiceAnswer | null;
  /** Given: the judge has `choiceDistribution`, like Jev. Left out: it has only `choice`. */
  distribution?: (question: ChoiceQuestion) => ChoiceDistribution | null;
};

/** A judge for tests: answers come from the given functions, `null` when none is given. */
export function createScriptedJudge(answers: ScriptedAnswers): Judge {
  const distribution = answers.distribution;
  return {
    provider: "scripted",
    model: "scripted",
    async noul(question) {
      return answers.noul?.(question) ?? null;
    },
    async choice<Option extends string>(question: ChoiceQuestion<Option>) {
      return (answers.choice?.(question) ?? null) as ChoiceAnswer<Option> | null;
    },
    ...(distribution
      ? {
          async choiceDistribution<Option extends string>(question: ChoiceQuestion<Option>) {
            return distribution(question) as ChoiceDistribution<Option> | null;
          },
        }
      : {}),
  };
}
