import { expect, test } from "bun:test";
import { streamText, tool, type ModelMessage } from "ai";
import { z } from "zod";
import { addOnsAfterOrder } from "./addOnsAfterOrder.ts";
import { says, scriptedModel } from "../scenarios/scriptedModel.ts";

const empty = tool({ inputSchema: z.object({}) });
const after = (value: Record<string, string | object>): ModelMessage[] => [
  { role: "user", content: "Tak" },
  { role: "assistant", content: [{ type: "tool-call", toolCallId: "c", toolName: "requestOrder", input: {} }] },
  { role: "tool", content: [{ type: "tool-result", toolCallId: "c", toolName: "requestOrder", output: { type: "json", value: value as never } }] },
];

async function choiceAfter(messages: ModelMessage[]) {
  const model = scriptedModel([says("Wysłane.")]);
  const text = await streamText({ model: addOnsAfterOrder(model), messages, tools: { requestOrder: empty, suggestAddOns: empty } }).text;
  return { text, choice: model.doStreamCalls[0]?.toolChoice };
}

test("right after a sent request the model may only ask for add-ons, and disobeying is no error", async () => {
  expect(await choiceAfter(after({ request: { id: "OR-1" } }))).toEqual({ text: "Wysłane.", choice: { type: "tool", toolName: "suggestAddOns" } });
});

test("a refused request leaves the choice to the model", async () => {
  expect((await choiceAfter(after({ error: "Not sent" }))).choice).toEqual({ type: "auto" });
});
