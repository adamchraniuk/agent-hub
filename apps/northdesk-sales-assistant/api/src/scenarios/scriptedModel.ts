import { simulateReadableStream } from "ai";
import { MockLanguageModelV4 } from "ai/test";

type ModelStream = Awaited<ReturnType<MockLanguageModelV4["doStream"]>>["stream"];
export type Chunks = (ModelStream extends ReadableStream<infer Part> ? Part : never)[];

const usage = {
  inputTokens: { total: 7, noCache: 7, cacheRead: undefined, cacheWrite: undefined },
  outputTokens: { total: 3, text: 3, reasoning: undefined },
};

let nextCall = 0;

export function callsTool(toolName: string, input: unknown): Chunks {
  nextCall += 1;
  return [
    { type: "tool-call", toolCallId: `call-${nextCall}`, toolName, input: JSON.stringify(input) },
    { type: "finish", finishReason: { unified: "tool-calls", raw: undefined }, usage },
  ];
}

export function callsTools(calls: [toolName: string, input: unknown][]): Chunks {
  return [
    ...calls.map(([toolName, input]) => {
      nextCall += 1;
      return { type: "tool-call" as const, toolCallId: `call-${nextCall}`, toolName, input: JSON.stringify(input) };
    }),
    { type: "finish", finishReason: { unified: "tool-calls", raw: undefined }, usage },
  ];
}

export function says(text: string): Chunks {
  return [
    { type: "text-start", id: "text-1" },
    { type: "text-delta", id: "text-1", delta: text },
    { type: "text-end", id: "text-1" },
    { type: "finish", finishReason: { unified: "stop", raw: undefined }, usage },
  ];
}

/** A model that plays the given steps in order, for running the scenario driver without a provider. */
export function scriptedModel(steps: Chunks[]) {
  const remaining = [...steps];
  return new MockLanguageModelV4({
    doStream: async ({ toolChoice }) => {
      // A script that answers at once stands for a model that has nothing to look up.
      if (toolChoice?.type === "required" && remaining[0] && !remaining[0].some((chunk) => chunk.type === "tool-call")) {
        return { stream: simulateReadableStream({ chunks: callsTool("noLookup", { reason: "already_looked_up" }) }) };
      }
      const chunks = remaining.shift();
      if (!chunks) throw new Error("The scripted model has no step left");
      return { stream: simulateReadableStream({ chunks }) };
    },
  });
}
