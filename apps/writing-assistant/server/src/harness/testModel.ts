import { MockLanguageModelV4 } from "ai/test";

const usage = {
  inputTokens: { total: 1, noCache: 1, cacheRead: undefined, cacheWrite: undefined },
  outputTokens: { total: 1, text: 1, reasoning: undefined },
};

/** A model for tests that answers with the given JSON values in turn, repeating the last, and keeps its prompts. */
export function jsonModel(...answers: unknown[]) {
  const prompts: string[] = [];
  const model = new MockLanguageModelV4({
    doGenerate: async (call) => {
      const answer = answers[Math.min(prompts.length, answers.length - 1)];
      prompts.push(JSON.stringify(call.prompt));
      return {
        content: [{ type: "text", text: JSON.stringify(answer) }],
        finishReason: { unified: "stop", raw: undefined },
        usage,
        warnings: [],
      };
    },
  });
  return { model, prompts };
}

/** A model that never answers before the abort signal fires. */
export function silentModel() {
  return new MockLanguageModelV4({
    doGenerate: (call) =>
      new Promise((_, reject) => {
        call.abortSignal?.addEventListener("abort", () => reject(call.abortSignal?.reason));
      }),
  });
}
