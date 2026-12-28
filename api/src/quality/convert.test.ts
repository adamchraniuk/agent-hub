import { expect, test } from "bun:test";
import { simulateReadableStream } from "ai";
import { MockLanguageModelV4 } from "ai/test";
import { handleChat, type AgentMessage } from "../agent/agent.ts";
import { COUNT_DAY, createDeps } from "../agent/fixtures.ts";
import { conversationFromChat, truncate, turnsFromMessages } from "./convert.ts";

type Part = AgentMessage["parts"][number];

function message(id: string, role: "user" | "assistant", parts: Part[]): AgentMessage {
  return { id, role, parts };
}

test("text parts become message turns and finished tool parts become tool turns", () => {
  const availability = {
    status: "partial",
    requestedQuantity: 40,
    product: { sku: "PAP-A4-080", name: "Copy paper A4 80 g", namePl: "Papier A4 80 g", category: "Paper", unit: "ream", unitPl: "ryza", unitPrice: 21.5, unitPriceGross: 26.45, available: 25 },
    availableNow: 25,
    missing: 15,
  } as const;
  const turns = turnsFromMessages([
    message("m1", "user", [{ type: "text", text: "Our last orders, and do you have 40 reams of A4?" }]),
    message("m2", "assistant", [
      { type: "step-start" },
      {
        type: "tool-getRecentOrders",
        toolCallId: "c1",
        state: "output-error",
        input: { customerId: "CUS-0003", proof: "wrong@example.com" },
        errorText: "The proof does not match this account.",
      },
      {
        type: "tool-checkAvailability",
        toolCallId: "c2",
        state: "output-available",
        input: { product: "A4 paper", quantity: 40 },
        output: availability,
      },
      { type: "text", text: "  " },
      { type: "text", text: "25 reams can ship today." },
    ]),
  ]);
  expect(turns).toEqual([
    { type: "message", speaker: "customer", text: "Our last orders, and do you have 40 reams of A4?" },
    {
      type: "tool",
      tool: "getRecentOrders",
      input: { customerId: "CUS-0003", proof: "wrong@example.com" },
      error: "The proof does not match this account.",
    },
    { type: "tool", tool: "checkAvailability", input: { product: "A4 paper", quantity: 40 }, output: availability },
    { type: "message", speaker: "assistant", text: "25 reams can ship today." },
  ]);
});

test("an order request still waiting for the customer's approval is left out; a declined one is recorded as not run", () => {
  const input = {
    customerId: "CUS-0003",
    proof: "1234567890",
    lines: [{ sku: "PAP-A4-080", quantity: 40 }],
    delivery: { recipient: "Biuro", street: "ul. Lipowa 12", postalCode: "15-001", city: "Białystok" },
  };
  const pending = turnsFromMessages([
    message("m1", "user", [{ type: "text", text: "Please order 40 reams" }]),
    message("m2", "assistant", [
      { type: "tool-requestOrder", toolCallId: "c1", state: "approval-requested", input, approval: { id: "a1" } },
    ]),
  ]);
  expect(pending).toEqual([{ type: "message", speaker: "customer", text: "Please order 40 reams" }]);

  const declined = turnsFromMessages([
    message("m2", "assistant", [
      { type: "tool-requestOrder", toolCallId: "c1", state: "output-denied", input, approval: { id: "a1", approved: false } },
    ]),
  ]);
  expect(declined).toEqual([
    { type: "tool", tool: "requestOrder", input, error: "Not run: the customer declined this request.", notRun: "customer_declined" },
  ]);

  const sentOutput = { request: { id: "OR-1" } } as never;
  const sent = turnsFromMessages([
    message("m2", "assistant", [
      { type: "tool-requestOrder", toolCallId: "c1", state: "output-available", input, output: sentOutput, approval: { id: "a1", approved: true } },
    ]),
  ]);
  expect(sent).toEqual([{ type: "tool", tool: "requestOrder", input, output: sentOutput, approvedByCustomer: true }]);

  const stopped = turnsFromMessages([
    message("m2", "assistant", [
      { type: "tool-requestOrder", toolCallId: "c1", state: "output-denied", input, approval: { id: "a1", approved: false, isAutomatic: true, reason: "Not sent: test." } },
    ]),
  ]);
  expect(stopped[0]).toMatchObject({ notRun: "app_stopped" });
  expect(stopped[0]).not.toHaveProperty("approvedByCustomer");
});

test("a chat is a customer chat titled by the customer's first message; without one there is nothing to record", () => {
  const long = "Do you have the heavy-duty stapler in stock and what would forty of them cost us this week?";
  const conversation = conversationFromChat(
    "abc",
    [message("m1", "user", [{ type: "text", text: long }])],
    new Date("2026-12-16T09:00:00.000Z"),
  );
  expect(conversation).toMatchObject({
    id: "CH-abc",
    kind: "customer_chat",
    source: "chat",
    startedAt: "2026-12-16T09:00:00.000Z",
    turns: [{ type: "message", speaker: "customer", text: long }],
  });
  expect(conversation?.title).toBe(truncate(long));
  expect(conversation?.title.length).toBeLessThanOrEqual(60);
  expect(conversation?.title.endsWith("…")).toBe(true);
  expect(conversationFromChat("abc", [message("m1", "assistant", [{ type: "text", text: "Hi" }])], new Date())).toBeUndefined();
});

const usage = {
  inputTokens: { total: 1, noCache: 1, cacheRead: undefined, cacheWrite: undefined },
  outputTokens: { total: 1, text: 1, reasoning: undefined },
};

type ModelStream = Awaited<ReturnType<MockLanguageModelV4["doStream"]>>["stream"];
type Chunks = (ModelStream extends ReadableStream<infer Chunk> ? Chunk : never)[];

function chatModel() {
  const steps: Chunks[] = [
    [
      { type: "tool-call", toolCallId: "c1", toolName: "noLookup", input: JSON.stringify({ reason: "greeting_or_thanks" }) },
      { type: "finish", finishReason: { unified: "tool-calls", raw: undefined }, usage },
    ],
    [
      { type: "text-start", id: "t1" },
      { type: "text-delta", id: "t1", delta: "Yes, we have it." },
      { type: "text-end", id: "t1" },
      { type: "finish", finishReason: { unified: "stop", raw: undefined }, usage },
    ],
  ];
  return new MockLanguageModelV4({
    doStream: async () => {
      const chunks = steps.shift();
      if (!chunks) throw new Error("The scripted model has no step left");
      return { stream: simulateReadableStream({ chunks }) };
    },
  });
}

async function post(body: unknown, model = chatModel()) {
  const recorded: { chatId: string; messages: AgentMessage[] }[] = [];
  const response = await handleChat(
    new Request("http://localhost/api/chat", { method: "POST", body: JSON.stringify(body) }),
    { deps: createDeps(), model, today: COUNT_DAY, onConversation: (chat) => recorded.push(chat), onError: () => {} },
  );
  await response.text();
  return recorded;
}

test("handleChat hands over the finished chat under the id the client sent", async () => {
  const messages = [{ id: "m1", role: "user", parts: [{ type: "text", text: "Do we have A4 copy paper?" }] }];
  const recorded = await post({ id: "chat-7", messages });
  expect(recorded).toHaveLength(1);
  expect(recorded[0]?.chatId).toBe("chat-7");

  const conversation = conversationFromChat("chat-7", recorded[0]?.messages ?? [], COUNT_DAY);
  expect(conversation?.kind).toBe("customer_chat");
  expect(conversation?.turns).toEqual([
    { type: "message", speaker: "customer", text: "Do we have A4 copy paper?" },
    { type: "message", speaker: "assistant", text: "Yes, we have it." },
  ]);
});

test("without a chat id the first message id identifies the chat", async () => {
  const recorded = await post({
    messages: [{ id: "first-message", role: "user", parts: [{ type: "text", text: "Do we have A4 copy paper?" }] }],
  });
  expect(recorded[0]?.chatId).toBe("first-message");
});

test("a response the model could not finish is not recorded", async () => {
  const failing = new MockLanguageModelV4({
    doStream: async () => {
      throw new Error("provider down");
    },
  });
  const messages = [{ id: "m1", role: "user", parts: [{ type: "text", text: "Do we have A4 copy paper?" }] }];
  expect(await post({ id: "chat-8", messages }, failing)).toEqual([]);
});

test("a refused tool call keeps the refusal as its error, for the judge and the transcript", () => {
  const errorText =
    'ToolRefusal: {"code":"proof_required","message":"Nie udało się potwierdzić konta. Proszę podać NIP firmy albo adres e-mail zarejestrowany w Northdesk."}';
  const turns = turnsFromMessages([
    message("m2", "assistant", [
      {
        type: "tool-cancelOrderRequest",
        toolCallId: "c1",
        state: "output-error",
        input: { requestId: "OR-0007", proof: "wrong" },
        errorText,
      },
    ]),
  ]);
  expect(turns).toEqual([{ type: "tool", tool: "cancelOrderRequest", input: { requestId: "OR-0007", proof: "wrong" }, error: errorText }]);
});
