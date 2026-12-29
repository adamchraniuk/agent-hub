import { wrapLanguageModel, type LanguageModel } from "ai";

type ModelObject = Parameters<typeof wrapLanguageModel>[0]["model"];

// The same prompt tends to get the same silence again (SCN-104, 3 of 4 plays), so the second try says what happened.
const NUDGE =
  "[Automatic note, not from the customer: your last turn was empty and the customer saw nothing. Continue now: call the tool that is needed next, or write your answer to the customer in their language. Do not mention this note.]";

/**
 * Now and then the model ends its turn after a tool result without a word, and the customer would see no answer.
 * Such a step is asked for once more; what it already streamed (nothing the customer could read) stays. When that
 * fails too, the stream carries an error, so it is logged and the customer is told to try again.
 */
export function neverSilent(model: LanguageModel): LanguageModel {
  if (typeof model === "string") return model;
  return wrapLanguageModel({
    model: model as ModelObject,
    middleware: {
      specificationVersion: "v4",
      wrapStream: async ({ doStream, params, model: wrapped }) => {
        const first = await doStream();
        type Part = typeof first.stream extends ReadableStream<infer P> ? P : never;
        const speaks = (part: Part) => part.type === "tool-call" || part.type === "error" || (part.type === "text-delta" && part.delta.trim() !== "");
        let answered = false;
        const once = new TransformStream<Part, Part>({
          async transform(part, controller) {
            if (speaks(part)) answered = true;
            if (part.type !== "finish" || answered) return controller.enqueue(part);
            try {
              const prompt = [...params.prompt, { role: "user" as const, content: [{ type: "text" as const, text: NUDGE }] }];
              const again = await wrapped.doStream({ ...params, prompt });
              for await (const next of again.stream) {
                if (next.type === "stream-start") continue;
                if (speaks(next)) answered = true;
                if (next.type === "finish" && !answered) throw new Error("The model gave no answer twice");
                controller.enqueue(next);
              }
            } catch (error) {
              controller.enqueue({ type: "error", error } as Part);
              controller.enqueue({ ...part, finishReason: { unified: "error", raw: undefined } });
            }
          },
        });
        return { ...first, stream: first.stream.pipeThrough(once) };
      },
    },
  });
}
