import { MockLanguageModelV4 } from "ai/test";

const usage = {
  inputTokens: { total: 1, noCache: 1, cacheRead: undefined, cacheWrite: undefined },
  outputTokens: { total: 1, text: 1, reasoning: undefined },
};

/** A model for tests that answers every call with the given JSON and keeps the prompts it was sent. */
export function jsonModel(answer: unknown | (() => unknown)) {
  const prompts: string[] = [];
  const model = new MockLanguageModelV4({
    doGenerate: async (call) => {
      prompts.push(JSON.stringify(call.prompt));
      const value = typeof answer === "function" ? (answer as () => unknown)() : answer;
      return {
        content: [{ type: "text", text: JSON.stringify(value) }],
        finishReason: { unified: "stop", raw: undefined },
        usage,
        warnings: [],
      };
    },
  });
  return { model, prompts };
}
