import { wrapLanguageModel, type LanguageModel } from "ai";

type ModelObject = Parameters<typeof wrapLanguageModel>[0]["model"];

const isSentRequest = (output: unknown) => {
  const { type, value } = output as { type: string; value?: unknown };
  return type === "json" && typeof value === "object" && value !== null && "request" in value && !("alreadyOpen" in value);
};

/**
 * Told by the requestOrder result to call suggestAddOns next, Haiku still skipped it in about one order of four.
 * The choice is forced here and not in prepareStep, because there a model that disobeys raises an error, and the
 * customer would see it right after their order was sent.
 */
export function addOnsAfterOrder(model: LanguageModel): LanguageModel {
  if (typeof model === "string") return model;
  return wrapLanguageModel({
    model: model as ModelObject,
    middleware: {
      specificationVersion: "v4",
      transformParams: async ({ params }) => {
        const last = params.prompt.at(-1);
        const justSent =
          last?.role === "tool" &&
          last.content.some((part) => part.type === "tool-result" && part.toolName === "requestOrder" && isSentRequest(part.output));
        const offered = params.tools?.some((item) => item.name === "suggestAddOns") && params.toolChoice?.type !== "none";
        return justSent && offered ? { ...params, toolChoice: { type: "tool", toolName: "suggestAddOns" } } : params;
      },
    },
  });
}
