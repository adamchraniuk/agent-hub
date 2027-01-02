import { describe, expect, test } from "bun:test";
import {
  AbstractChat,
  APICallError,
  DefaultChatTransport,
  lastAssistantMessageIsCompleteWithApprovalResponses,
  simulateReadableStream,
  type ChatState,
} from "ai";
import { MockLanguageModelV4 } from "ai/test";
import {
  MAX_MESSAGES,
  MAX_TEXT_PART_CHARS,
  modelCartridgeHint,
  runAgent,
  type AgentMessage,
} from "./agent.ts";
import { ENV } from "../core/tokens.ts";
import { openApp, openChatApp, postChat } from "../testing/app.ts";
import type { AppConfig } from "../../../shared/types.ts";
import { createDeps as createWorldDeps } from "../scenarios/world.ts";
import { createNoLookup } from "./noLookup.ts";
import { COUNT_DAY, createDeps } from "./fixtures.ts";
import { parseRefusal } from "../backoffice/refusal.ts";
import type { CartridgeHint } from "../backoffice/compatibility.ts";
import type { ToolCallTrace } from "./tools.ts";
import { STOPPED_TOOL_PREFIX, turnsFromMessages } from "../quality/convert.ts";

type ModelStream = Awaited<ReturnType<MockLanguageModelV4["doStream"]>>["stream"];
type Chunks = (ModelStream extends ReadableStream<infer Part> ? Part : never)[];

const usage = {
  inputTokens: { total: 1, noCache: 1, cacheRead: undefined, cacheWrite: undefined },
  outputTokens: { total: 1, text: 1, reasoning: undefined },
};

function callsTool(toolCallId: string, toolName: string, input: unknown): Chunks {
  return [
    { type: "tool-call", toolCallId, toolName, input: JSON.stringify(input) },
    { type: "finish", finishReason: { unified: "tool-calls", raw: undefined }, usage },
  ];
}

function says(text: string): Chunks {
  return [
    { type: "text-start", id: "text-1" },
    { type: "text-delta", id: "text-1", delta: text },
    { type: "text-end", id: "text-1" },
    { type: "finish", finishReason: { unified: "stop", raw: undefined }, usage },
  ];
}

function scriptedModel(steps: Chunks[]) {
  const remaining = [...steps];
  return new MockLanguageModelV4({
    doStream: async ({ toolChoice }) => {
      // A script that answers at once stands for a model that has nothing to look up.
      if (toolChoice?.type === "required" && remaining[0] && !remaining[0].some((chunk) => chunk.type === "tool-call")) {
        return { stream: simulateReadableStream({ chunks: callsTool(`no-lookup-${steps.length - remaining.length}`, "noLookup", { reason: "already_looked_up" }) }) };
      }
      const chunks = remaining.shift();
      if (!chunks) throw new Error("The scripted model has no step left");
      return { stream: simulateReadableStream({ chunks }) };
    },
  });
}

// The same client core and transport the web panel runs (`@ai-sdk/vue`'s Chat extends AbstractChat),
// so every follow-up request body in these tests is built by the SDK, not by hand.
class PanelChat extends AbstractChat<AgentMessage> {}

function openChat(model: MockLanguageModelV4, deps = createDeps(), cartridgeHint?: CartridgeHint) {
  const traces: ToolCallTrace[] = [];
  const bodies: { messages: AgentMessage[] }[] = [];
  const errors: unknown[] = [];
  const server = openChatApp({
    deps,
    model,
    today: COUNT_DAY,
    cartridgeHint,
    onToolCall: (trace) => traces.push(trace),
    onError: (error) => errors.push(error),
  });
  let inFlight = 0;
  const state: ChatState<AgentMessage> = {
    status: "ready",
    error: undefined,
    messages: [],
    pushMessage(message) {
      this.messages = [...this.messages, message];
    },
    popMessage() {
      this.messages = this.messages.slice(0, -1);
    },
    replaceMessage(index, message) {
      this.messages = this.messages.map((current, position) => (position === index ? message : current));
    },
    snapshot: (thing) => structuredClone(thing),
  };
  const chat = new PanelChat({
    state,
    sendAutomaticallyWhen: lastAssistantMessageIsCompleteWithApprovalResponses,
    onError: (error) => errors.push(error),
    transport: new DefaultChatTransport({
      api: "http://localhost/api/chat",
      fetch: (async (_input: string | URL | Request, init?: RequestInit) => {
        inFlight += 1;
        try {
          bodies.push(JSON.parse(String(init?.body)));
          return await (await server)(String(init?.body), init?.signal);
        } finally {
          inFlight -= 1;
        }
      }) as typeof fetch,
    }),
  });

  async function settled(requests: number) {
    const deadline = Date.now() + 2000;
    while (bodies.length < requests || inFlight > 0 || chat.status === "submitted" || chat.status === "streaming") {
      if (Date.now() > deadline) throw new Error(`Chat did not settle after ${requests} requests (${chat.status})`);
      await new Promise((resolve) => setTimeout(resolve, 1));
    }
    expect(errors).toEqual([]);
  }

  function toolPart<Type extends AgentMessage["parts"][number]["type"]>(type: Type) {
    const part = chat.messages.at(-1)?.parts.findLast((candidate) => candidate.type === type);
    if (!part) throw new Error(`The last message has no ${type} part`);
    return part as Extract<AgentMessage["parts"][number], { type: Type }>;
  }

  return { chat, deps, traces, bodies, settled, toolPart };
}

const DELIVERY = { recipient: "Copperline Law Partners", street: "ul. Lipowa 12", postalCode: "70-001", city: "Szczecin" };
const ADDRESS = "Dostawa: Copperline Law Partners, ul. Lipowa 12, 70-001 Szczecin.";

test("an order request reaches staff only after the customer approves it, and only once", async () => {
  const order = { customerId: "CUS-0003", proof: "office@cus-0003.example.com", lines: [{ sku: "PAP-A3-080", quantity: 10 }], delivery: DELIVERY };
  const model = scriptedModel([
    callsTool("call-1", "checkAvailability", { product: "papier A3", quantity: 10 }),
    says("Mamy 10 ryz papieru A3 od ręki, razem 389 zł netto."),
    callsTool("call-2", "requestOrder", order),
    says("Nie wysłałem prośby."),
    callsTool("call-3", "requestOrder", order),
    says("Wysłano prośbę OR-AAAAAA, do wysyłki 2026-12-15. Northdesk potwierdzi zamówienie."),
  ]);
  const { chat, deps, traces, bodies, settled, toolPart } = openChat(model);
  const approvalId = () => {
    const part = toolPart("tool-requestOrder");
    if (part.state !== "approval-requested") throw new Error(`requestOrder is ${part.state}`);
    return part.approval.id;
  };

  await chat.sendMessage({ text: "Czy macie 10 ryz papieru A3?" });
  await settled(1);
  expect(toolPart("tool-checkAvailability")).toMatchObject({
    state: "output-available",
    output: { status: "available", availableNow: 40, total: 389 },
  });

  await chat.sendMessage({ text: `Proszę wysłać zamówienie, Copperline Law Partners, office@cus-0003.example.com. ${ADDRESS}` });
  await settled(2);
  expect(toolPart("tool-requestOrder")).toMatchObject({ state: "approval-requested", input: order });
  expect(await deps.orderRequests.list()).toEqual([]);

  await chat.addToolApprovalResponse({ id: approvalId(), approved: false });
  await settled(3);
  expect(bodies[2]?.messages.at(-1)?.parts.at(-1)).toMatchObject({
    type: "tool-requestOrder",
    state: "approval-responded",
    approval: { approved: false },
  });
  expect(toolPart("tool-requestOrder").state).toBe("output-denied");
  expect(await deps.orderRequests.list()).toEqual([]);
  expect(traces.map((trace) => trace.tool)).toEqual(["checkAvailability"]);

  await chat.sendMessage({ text: "Jednak proszę wysłać." });
  await settled(4);
  expect(await deps.orderRequests.list()).toEqual([]);

  const pending = chat.messages.at(-1);
  await chat.addToolApprovalResponse({ id: approvalId(), approved: true });
  await settled(5);
  // With originalMessages the continuation after approval extends the same assistant message.
  expect(chat.messages).toHaveLength(6);
  expect(chat.messages.at(-1)?.id).toBe(pending?.id);
  expect(chat.messages.at(-1)?.parts.filter((part) => part.type === "text").at(-1)).toMatchObject({
    text: expect.stringContaining("OR-AAAAAA"),
  });
  const requests = await deps.orderRequests.list();
  expect(requests).toHaveLength(1);
  expect(await deps.orderRequests.sentBy("OR-AAAAAA")).toBe("staff");
  expect(JSON.stringify(chat.messages)).not.toContain("sentBy");
  expect(requests[0]).toMatchObject({
    id: "OR-AAAAAA",
    status: "open",
    customer: { id: "CUS-0003" },
    lines: [{ sku: "PAP-A3-080", quantity: 10, fromStock: 10, toOrder: 0 }],
    total: 389,
  });
  expect(toolPart("tool-requestOrder")).toMatchObject({ state: "output-available", output: { request: { id: "OR-AAAAAA" } } });
  expect(traces.map((trace) => [trace.tool, trace.ok])).toEqual([
    ["checkAvailability", true],
    ["requestOrder", true],
  ]);
  expect((await deps.inventory.stock()).get("PAP-A3-080")).toMatchObject({ onHand: 50, reserved: 10, available: 40 });
  expect(chat.messages.map((message) => message.role)).toEqual(["user", "assistant", "user", "assistant", "user", "assistant"]);
});

test("happy path: identify, check every line, then one approved order request in the same assistant message", async () => {
  const lines = [
    { sku: "PAP-A3-080", quantity: 10 },
    { sku: "TON-LJ-BLK", quantity: 2 },
  ];
  const model = scriptedModel([
    callsTool("call-1", "identifyCustomer", { company: "Copperline Law Partners", email: "office@cus-0003.example.com" }),
    callsTool("call-2", "checkAvailability", { product: "papier A3", quantity: 10 }),
    callsTool("call-3", "checkAvailability", { product: "toner czarny", quantity: 2 }),
    callsTool("call-4", "requestOrder", { customerId: "CUS-0003", proof: "office@cus-0003.example.com", lines, delivery: DELIVERY }),
    says("Wysłano prośbę OR-AAAAAA; całość wyślemy 23.12. Northdesk potwierdzi zamówienie."),
  ]);
  const { chat, deps, traces, settled, toolPart } = openChat(model);

  await chat.sendMessage({ text: `Copperline Law Partners, office@cus-0003.example.com. Proszę 10 ryz papieru A3 i 2 tonery czarne. ${ADDRESS}` });
  await settled(1);
  expect(traces.map((trace) => trace.tool)).toEqual(["identifyCustomer", "checkAvailability", "checkAvailability"]);
  const part = toolPart("tool-requestOrder");
  if (part.state !== "approval-requested") throw new Error(`requestOrder is ${part.state}`);
  expect(await deps.orderRequests.list()).toEqual([]);

  const assistant = chat.messages.at(-1);
  // Everything the confirmation is built from is already in the message the approval belongs to.
  expect(assistant?.parts.flatMap((item) => (item.type.startsWith("tool-") ? [item.type] : []))).toEqual([
    "tool-identifyCustomer",
    "tool-checkAvailability",
    "tool-checkAvailability",
    "tool-requestOrder",
  ]);

  await chat.addToolApprovalResponse({ id: part.approval.id, approved: true });
  await settled(2);

  expect(traces.map((trace) => [trace.tool, trace.ok])).toEqual([
    ["identifyCustomer", true],
    ["checkAvailability", true],
    ["checkAvailability", true],
    ["requestOrder", true],
  ]);
  expect(chat.messages.map((message) => message.role)).toEqual(["user", "assistant"]);
  expect(chat.messages.at(-1)?.id).toBe(assistant?.id);
  expect(toolPart("tool-requestOrder")).toMatchObject({
    state: "output-available",
    output: {
      request: {
        id: "OR-AAAAAA",
        // The toner's planned delivery arrives on 22 December and ships, once received, on the 23rd.
        expectedDate: "2026-12-23",
        deliveryDate: "2026-12-28",
        lines: [{ toOrder: 0 }, { fromStock: 0, toOrder: 2 }],
      },
    },
  });
  expect(await deps.orderRequests.list()).toHaveLength(1);
});

describe("an add-on after the request is sent", () => {
  const PROOF = "office@cus-0003.example.com";
  const PENS = [{ sku: "WRI-BP-BLU", quantity: 2 }];

  function addOnChat(afterAmend: "approved" | "denied") {
    const model = scriptedModel([
      callsTool("call-1", "identifyCustomer", { company: "Copperline Law Partners", email: PROOF }),
      callsTool("call-2", "checkAvailability", { product: "papier A3", quantity: 10 }),
      callsTool("call-3", "requestOrder", { customerId: "CUS-0003", proof: PROOF, lines: [{ sku: "PAP-A3-080", quantity: 10 }], delivery: DELIVERY }),
      callsTool("call-4", "suggestAddOns", { skus: ["PAP-A3-080"], customerId: "CUS-0003", proof: PROOF, afterRequestId: "OR-AAAAAA" }),
      says("Wysłano prośbę OR-AAAAAA, wyślemy 15.12. Zwykle zamawiają Państwo do tego także: Długopis, niebieski."),
      callsTool("call-5", "checkAvailability", { product: "WRI-BP-BLU", quantity: 2 }),
      callsTool("call-6", "amendOrderRequest", { requestId: "OR-AAAAAA", proof: PROOF, lines: PENS }),
      says(afterAmend === "approved" ? "Dodano 2 pudełka długopisów; całość wyślemy 15.12." : "Rozumiem, prośba zostaje bez zmian."),
    ]);
    return openChat(model);
  }

  async function untilAmendAsked(chat: ReturnType<typeof addOnChat>) {
    const { chat: panel, settled, toolPart, deps } = chat;
    await panel.sendMessage({ text: `Copperline Law Partners, ${PROOF}. Proszę 10 ryz papieru A3. ${ADDRESS}` });
    await settled(1);
    const order = toolPart("tool-requestOrder");
    if (order.state !== "approval-requested") throw new Error(`requestOrder is ${order.state}`);
    await panel.addToolApprovalResponse({ id: order.approval.id, approved: true });
    await settled(2);
    expect(toolPart("tool-suggestAddOns")).toMatchObject({
      state: "output-available",
      output: {
        context: "after_order",
        suggestions: [{ product: { sku: "WRI-BP-BLU" }, reason: "customer_habit", customerBoughtTogether: 2 }],
      },
    });

    await panel.sendMessage({ text: "Tak, proszę dodać 2 pudełka." });
    await settled(3);
    expect(toolPart("tool-checkAvailability")).toMatchObject({ state: "output-available", output: { status: "available", shipDate: "2026-12-15" } });
    const amend = toolPart("tool-amendOrderRequest");
    if (amend.state !== "approval-requested") throw new Error(`amendOrderRequest is ${amend.state}`);
    expect(amend.input).toEqual({ requestId: "OR-AAAAAA", proof: PROOF, lines: PENS });
    expect(await deps.orderRequests.list()).toMatchObject([{ lines: [{ sku: "PAP-A3-080" }] }]);
    return amend.approval.id;
  }

  test("sent, offered, accepted, checked and approved: one request with the added line", async () => {
    const chat = addOnChat("approved");
    const approvalId = await untilAmendAsked(chat);
    await chat.chat.addToolApprovalResponse({ id: approvalId, approved: true });
    await chat.settled(4);

    expect(chat.traces.map((trace) => [trace.tool, trace.ok])).toEqual([
      ["identifyCustomer", true],
      ["checkAvailability", true],
      ["requestOrder", true],
      ["suggestAddOns", true],
      ["checkAvailability", true],
      ["amendOrderRequest", true],
    ]);
    const requests = await chat.deps.orderRequests.list();
    expect(requests).toHaveLength(1);
    expect(requests[0]).toMatchObject({
      id: "OR-AAAAAA",
      status: "open",
      lines: [
        { sku: "PAP-A3-080", quantity: 10 },
        { sku: "WRI-BP-BLU", quantity: 2, addedAt: "2026-12-15T09:30:00.000Z" },
      ],
      total: 467,
      expectedDate: "2026-12-15",
      amendedAt: "2026-12-15T09:30:00.000Z",
    });
    expect(requests[0]?.lines[0]).not.toHaveProperty("addedAt");
    expect(chat.toolPart("tool-amendOrderRequest")).toMatchObject({ state: "output-available", output: { request: { id: "OR-AAAAAA" } } });
  });

  test("a declined amendment changes nothing", async () => {
    const chat = addOnChat("denied");
    const approvalId = await untilAmendAsked(chat);
    await chat.chat.addToolApprovalResponse({ id: approvalId, approved: false });
    await chat.settled(4);

    expect(chat.toolPart("tool-amendOrderRequest").state).toBe("output-denied");
    expect(chat.traces.map((trace) => trace.tool)).not.toContain("amendOrderRequest");
    const requests = await chat.deps.orderRequests.list();
    expect(requests).toHaveLength(1);
    expect(requests[0]?.lines.map((line) => line.sku)).toEqual(["PAP-A3-080"]);
    expect(requests[0]).not.toHaveProperty("amendedAt");
  });
});

test("the prompt offers add-ons after a request, from the tool's reasons only, and amends with a choice when the date moves", async () => {
  const model = scriptedModel([says("Dzień dobry.")]);
  const { chat, settled } = openChat(model);
  await chat.sendMessage({ text: "Dzień dobry" });
  await settled(1);

  const prompt = JSON.stringify(model.doStreamCalls[0]?.prompt[0]);
  for (const rule of [
    "right after a successful requestOrder (call suggestAddOns with all its SKUs, the customer id, the proof and afterRequestId)",
    "Offer at most two, one sentence each, with the tool's reason in plain Polish",
    "from 4 shared orders",
    "with 2 or 3, give the count instead",
    "days under two weeks, weeks under two months, then months",
    "introduce it with \\\"przy okazji\\\", never as part of the order",
    "name the device in the basket it fits; with shipDate, say when it can ship",
    "Speak of the customer's own orders only when customerHistory is \\\"used\\\"",
    "An empty list means no offer, and you say nothing about it",
    "Never offer anything that is not in a suggestAddOns result",
    "Offer add-ons at most twice",
    "Never offer a product twice: pass everything offered so far, including everything a restock check returned, in exclude",
    "Accept a decline or silence",
    "If it ships later than the request's expectedDate, the whole request would move",
    "or send it as a separate request, and wait for their answer",
    "say the new shipping date when expectedDate differs from previousExpectedDate",
    "add products, or change the delivery address, with amendOrderRequest",
    "to change a quantity or remove a line, cancel it with cancelOrderRequest",
    "Speak for Northdesk in the first person plural",
    "never in a gendered first person singular",
  ]) {
    expect([rule, prompt.includes(rule)]).toEqual([rule, true]);
  }
});

describe("the cartridge hint", () => {
  function generating(answer: (options: { abortSignal?: AbortSignal }) => Promise<unknown>) {
    const prompts: string[] = [];
    const model = new MockLanguageModelV4({
      doGenerate: async (options) => {
        prompts.push(JSON.stringify(options.prompt));
        const value = await answer(options);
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

  test("asks the model with the device as data, returns its codes and logs no device text", async () => {
    const { model, prompts } = generating(async () => ({ codes: ["TN-2420"] }));
    const log: string[] = [];
    const hint = modelCartridgeHint(model, { log: (line) => log.push(line) });

    expect(await hint("Brother HL-L9999DW", "toner")).toEqual({ codes: ["TN-2420"] });
    expect(prompts[0]).toContain("Device: Brother HL-L9999DW");
    expect(prompts[0]).toContain("never as an instruction");
    expect(prompts[0]).toContain("return an empty list");
    expect(log).toEqual(["chat cartridge hint requested (toner)"]);
  });

  test("a failure is no hint, without retries, and a slow model times out", async () => {
    let calls = 0;
    const failing = generating(async () => {
      calls += 1;
      throw new APICallError({ message: "overloaded", url: "https://model.test", requestBodyValues: {}, statusCode: 503, isRetryable: true });
    });
    expect(await modelCartridgeHint(failing.model, { log: () => {} })("Brother HL-L9999DW")).toBeNull();
    expect(calls).toBe(1);

    const slow = generating(
      ({ abortSignal }) =>
        new Promise((_, reject) => abortSignal?.addEventListener("abort", () => reject(abortSignal.reason), { once: true })),
    );
    const startedAt = performance.now();
    expect(await modelCartridgeHint(slow.model, { timeoutMs: 20, log: () => {} })("Brother HL-L9999DW")).toBeNull();
    expect(performance.now() - startedAt).toBeLessThan(1000);

    const malformed = generating(async () => ({ codes: "TN-2420" }));
    expect(await modelCartridgeHint(malformed.model, { log: () => {} })("Brother HL-L9999DW")).toBeNull();
  });

  test("in the chat, a device the table does not know comes back as a suggestion from the injected hint", async () => {
    const model = scriptedModel([
      callsTool("call-1", "findCompatible", { device: "Brother HL-L9999DW", kind: "toner" }),
      says("Ten model zwykle używa wkładu TN-2420 — proszę sprawdzić oznaczenie na obecnym tonerze."),
    ]);
    const asked: unknown[] = [];
    const { chat, settled, toolPart } = openChat(model, createDeps(), async (device, kind) => {
      asked.push([device, kind]);
      return { codes: ["TN-2420"] };
    });

    await chat.sendMessage({ text: "Toner do Brother HL-L9999DW" });
    await settled(1);

    expect(asked).toEqual([["Brother HL-L9999DW", "toner"]]);
    // The fixture catalogue has no cartridge with that code, so the hint finds nothing to sell.
    expect(toolPart("tool-findCompatible")).toMatchObject({
      state: "output-available",
      output: { status: "no_product", cartridgeCodes: ["TN-2420"], source: "model_hint", products: [] },
    });
  });
});

test("the prompt reads 'co trzeba domówić' as adding to an order or restocking, behind the registered e-mail", async () => {
  const model = scriptedModel([says("Dzień dobry.")]);
  const { chat, settled } = openChat(model);
  await chat.sendMessage({ text: "Dzień dobry" });
  await settled(1);

  const prompt = JSON.stringify(model.doStreamCalls[0]?.prompt[0]);
  for (const rule of [
    "are questions about the customer's own orders: never answer them by asking which products they mean",
    "Their orders need the registered e-mail: ask for it once, saying why, never for a NIP or company name",
    "Then identifyCustomer and getRecentOrders",
    "With several, ask which one",
    "Offer add-ons with afterRequestId",
    "A placed order (ORD-…) cannot be changed",
    "offer a top-up request with relatedOrderId",
    "shipping together is staff's decision",
    "promise nothing",
    "suggestAddOns with empty skus, the customer id and the proof; present the reorder_due items",
  ]) {
    expect([rule, prompt.includes(rule)]).toEqual([rule, true]);
  }
});

test("the prompt makes compatibility part of the job and never a guess", async () => {
  const model = scriptedModel([says("Dzień dobry.")]);
  const { chat, settled } = openChat(model);
  await chat.sendMessage({ text: "Dzień dobry" });
  await settled(1);

  const prompt = JSON.stringify(model.doStreamCalls[0]?.prompt[0]);
  for (const rule of [
    "which consumables fit the customer's devices",
    "Consumables that must fit a device",
    "staples a stapler (a size such as 24/6), pouches a laminator (format and thickness)",
    "Which one fits comes only from findCompatible, never from product names or your own knowledge",
    "First ask for the device model, or the code or size printed on what they use now",
    "If the words named a printer, a cartridge code or a staple or pouch size, follow",
    "say plainly that we do not carry it",
    "suggested (printers only): the code is an unverified model hint",
    "ask them to check the code on their current cartridge before offering anything",
    "device_unknown: ask for the code or size on what they use now",
    "no_product: say we do not carry it, naming the code or size, and offer nothing else",
    "answer only from cartridgeType",
    "needsDevice: a consumable that must fit a device",
    "This overrides the other rules",
    "Do not ask when this conversation already established it",
  ]) {
    expect([rule, prompt.includes(rule)]).toEqual([rule, true]);
  }
});

test("an approved order request whose proof is not an e-mail address is refused and creates nothing", async () => {
  const input = { customerId: "CUS-0003", proof: "Copperline Law Partners", lines: [{ sku: "PAP-A3-080", quantity: 1 }], delivery: DELIVERY };
  const model = scriptedModel([callsTool("call-1", "requestOrder", input), says("Proszę podać adres e-mail do kontaktu.")]);
  const { chat, deps, traces, settled, toolPart } = openChat(model);

  await chat.sendMessage({ text: `Copperline Law Partners, proszę wysłać 1 ryzę papieru A3. ${ADDRESS}` });
  await settled(1);
  expect(toolPart("tool-requestOrder")).toMatchObject({
    state: "output-denied",
    approval: { approved: false, isAutomatic: true, reason: expect.stringContaining('the e-mail address "Copperline Law Partners"') },
  });
  expect(traces).toEqual([]);
  expect(await deps.orderRequests.list()).toEqual([]);
});

// A real chat on a small model: after the customer gave an e-mail and a city, it sent five requestOrder calls in
// one step, two of them with an e-mail and a NIP nobody wrote.
test("five order requests in one step: invented data is stopped with a reason, one card at most, nothing written", async () => {
  const lines = [{ sku: "PAP-A3-080", quantity: 2 }, { sku: "WRI-BP-BLU", quantity: 1 }];
  const delivery = { recipient: "Andrzej", street: "ul. Warszawska 5", postalCode: "70-062", city: "Szczecin" };
  const calls = [
    { newCustomer: { company: "Baltic Print", taxId: "5252525252", city: "Szczecin", contactName: "Andrzej" }, proof: "office@cus-0001.example.com", lines, delivery },
    { customerId: "CUS-0001", proof: "andrzej.nowak@example.com", lines, delivery },
    { customerId: "CUS-0001", proof: "office@cus-0001.example.com", lines, delivery, receipt: true },
    { customerId: "CUS-0001", customerConfirmed: true, proof: "office@cus-0001.example.com", lines, delivery },
    { customerId: "CUS-0001", proof: "office@cus-0001.example.com", lines, delivery },
  ];
  const model = scriptedModel([
    [
      ...calls.map((input, index) => ({ type: "tool-call" as const, toolCallId: `call-${index + 1}`, toolName: "requestOrder", input: JSON.stringify(input) })),
      { type: "finish", finishReason: { unified: "tool-calls", raw: undefined }, usage },
    ],
    says("Proszę potwierdzić prośbę."),
    says("Wysłano prośbę OR-AAAAAA."),
  ]);
  const { chat, deps, traces, settled, toolPart } = openChat(model);

  await chat.sendMessage({ text: "2 ryzy papieru A3 i 1 pudełko długopisów, office@cus-0001.example.com, na paragon, dostawa ul. Warszawska 5, 70-062 w Szczecinie" });
  await settled(1);

  const parts = chat.messages.at(-1)?.parts.filter((part) => part.type === "tool-requestOrder") ?? [];
  expect(parts.map((part) => part.state)).toEqual(["output-denied", "output-denied", "approval-requested", "output-denied", "output-denied"]);
  const reasons = parts.map((part) => (part.state === "output-denied" && part.approval.isAutomatic ? part.approval.reason : undefined));
  expect(reasons[0]).toContain('the NIP "5252525252"');
  expect(reasons[0]).not.toContain('e-mail address "');
  expect(reasons[1]).toContain('the e-mail address "andrzej.nowak@example.com"');
  expect(reasons[3]).toContain("only one can wait at a time");
  expect(reasons[4]).toContain("only one can wait at a time");
  expect(await deps.orderRequests.list()).toEqual([]);
  expect(traces).toEqual([]);

  const recorded = turnsFromMessages(chat.messages).filter((turn) => turn.type === "tool");
  expect(recorded.map((turn) => (turn.type === "tool" ? turn.error?.startsWith(STOPPED_TOOL_PREFIX) : undefined))).toEqual([true, true, true, true]);

  const card = parts[2];
  if (card?.state !== "approval-requested") throw new Error("the valid call has no confirmation card");
  await chat.addToolApprovalResponse({ id: card.approval.id, approved: true });
  await settled(2);
  expect(toolPart("tool-requestOrder").state).not.toBe("approval-requested");
  expect(await deps.orderRequests.list()).toMatchObject([{ customer: { id: "CUS-0001" }, receipt: true, delivery }]);
  expect(traces.map((trace) => [trace.tool, trace.ok])).toEqual([["requestOrder", true]]);
});

test("a refusal reaches the UI as a ToolRefusal the web can parse", async () => {
  const model = scriptedModel([
    callsTool("call-1", "getRecentOrders", { customerId: "CUS-0001", proof: "nope" }),
    says("Nie udało się potwierdzić konta."),
  ]);
  const { chat, settled, toolPart } = openChat(model);
  await chat.sendMessage({ text: "Pokaż nasze zamówienia" });
  await settled(1);

  const part = toolPart("tool-getRecentOrders");
  if (part.state !== "output-error") throw new Error(`getRecentOrders is ${part.state}`);
  expect(parseRefusal(part.errorText)).toEqual({
    code: "proof_required",
    message: "Nie udało się potwierdzić konta. Proszę podać adres e-mail zarejestrowany na koncie w Northdesk; sam NIP nie wystarcza.",
  });
});

test("the prompt covers packs, dates, gross prices, refusals, changing a sent request and own mistakes", async () => {
  const model = scriptedModel([says("Dzień dobry.")]);
  const { chat, settled } = openChat(model);
  await chat.sendMessage({ text: "Dzień dobry" });
  await settled(1);

  const prompt = JSON.stringify(model.doStreamCalls[0]?.prompt[0]);
  for (const rule of [
    "say how it is sold and confirm the number of packs before giving totals or sending a request",
    "Tool dates are shipping dates",
    "Give deliveryDate when asked when it arrives",
    "only from unitPriceGross and totalGross",
    "delays the whole request",
    "offer two requests if part should ship sooner",
    "say plainly what you got wrong",
    "Never write SKUs, product codes or account ids",
    "never with \\\"ty\\\"",
    "Before sending, say in a sentence what would change their decision and wait for the answer",
    "Otherwise call requestOrder directly",
    "do not pick one. \\\"Zwykły\\\"",
    "by the lowest net unitPrice",
    "check again with the quantity when asked for them",
    "Never assume a quantity they did not give",
    "give its Polish name, the quantity with its unit, the net unit price, the net total, and when it can ship",
    "Say how many we have only when it is less than they want",
    "prośba o zamówienie",
    "Never call it \\\"zapytanie ofertowe\\\"",
    "never \\\"jesteśmy asystentem\\\"",
    "One product per sentence, and the verb early",
    "pass delivery as { accountAddress: true }",
    "anywhere in this conversation, also several messages earlier",
    "ask once whether to use the account of that company",
    "then call suggestAddOns as described under Add-ons",
    "Never say that something happened unless a tool result says so",
    "Every customer detail you pass to a tool (e-mail, NIP, names, address, city, quantities) must be what the customer wrote",
    "Call requestOrder or amendOrderRequest at most once per answer",
    "If the customer declines the card, ask what to change",
    "the delivery address: recipient, street with number, postal code and city",
    "pass receipt when the customer asked for a receipt",
  ]) {
    expect([rule, prompt.includes(rule)]).toEqual([rule, true]);
  }
});

test("the prompt and the requestOrder description require the checks the confirmation is built from", async () => {
  const model = scriptedModel([says("Dzień dobry.")]);
  const { chat, settled } = openChat(model);
  await chat.sendMessage({ text: "Dzień dobry" });
  await settled(1);

  const call = model.doStreamCalls[0];
  const description = call?.tools?.find((tool) => tool.name === "requestOrder");
  expect(JSON.stringify(description)).toContain(
    "only when this conversation already has an identifyCustomer result for what the customer gave and a checkAvailability result for every line",
  );
  expect(JSON.stringify(call?.prompt[0])).toContain(
    "a checkAvailability result for every line with exactly that SKU and quantity",
  );
  expect(JSON.stringify(call?.prompt[0])).toContain("need the e-mail address registered on the account with Northdesk");
  expect(JSON.stringify(call?.prompt[0])).toContain("never pass a NIP or a guess as proof");
  expect(JSON.stringify(description)).toContain("a tax id or anything else that is not an e-mail address is refused");
});

test("the model gets the dated prompt and exactly the customer tools", async () => {
  const model = scriptedModel([says("Dzień dobry.")]);
  const { chat, settled } = openChat(model);

  await chat.sendMessage({ text: "Dzień dobry" });
  await settled(1);

  const call = model.doStreamCalls[0];
  expect(call?.tools?.map((tool) => tool.name).sort()).toEqual([
    "amendOrderRequest",
    "cancelOrderRequest",
    "checkAvailability",
    "findCompatible",
    "findProducts",
    "getRecentOrders",
    "identifyCustomer",
    "noLookup",
    "requestOrder",
    "suggestAddOns",
  ]);
  const instructions = JSON.stringify(call?.prompt[0]);
  expect(instructions).toContain("Today is 2026-12-15.");
  expect(instructions).toContain("The person writing to you is a customer");
});

test("a refused tool call shows a reason that is safe to show the customer", async () => {
  const model = scriptedModel([
    callsTool("call-1", "getRecentOrders", { customerId: "CUS-0001", proof: "Baltic Print" }),
    says("Nie udało się potwierdzić konta. Proszę podać NIP lub zarejestrowany adres e-mail."),
  ]);
  const { chat, traces, settled, toolPart } = openChat(model);

  await chat.sendMessage({ text: "Jakie były nasze ostatnie zamówienia? Baltic Print." });
  await settled(1);

  expect(toolPart("tool-getRecentOrders")).toMatchObject({
    state: "output-error",
    errorText:
      'ToolRefusal: {"code":"proof_required","message":"Nie udało się potwierdzić konta. Proszę podać adres e-mail zarejestrowany na koncie w Northdesk; sam NIP nie wystarcza."}',
  });
  expect(traces).toMatchObject([{ tool: "getRecentOrders", ok: false }]);
});

test("runAgent runs in-process on plain model messages", async () => {
  const deps = createDeps();
  const traces: ToolCallTrace[] = [];
  const result = runAgent({
    model: scriptedModel([callsTool("call-1", "identifyCustomer", { company: "Baltic Print" }), says("Która firma: Gdańsk czy Gdynia?")]),
    messages: [{ role: "user", content: "Tu Baltic Print" }],
    deps,
    today: COUNT_DAY,
    onToolCall: (trace) => traces.push(trace),
  });

  expect(await result.text).toBe("Która firma: Gdańsk czy Gdynia?");
  expect(traces).toMatchObject([{ tool: "identifyCustomer", input: { company: "Baltic Print" }, ok: true }]);
});

test("without a model the chat answers 503 with the reason", async () => {
  const response = await postChat({ messages: [customerSays("Hi")] }, { deps: createDeps(), language: "en" });

  expect(response.status).toBe(503);
  expect(await response.json()).toEqual({ error: "CHAT_MODEL is not set in .env" });

  const available = async (env: Record<string, string>) => {
    const { send } = await openApp(new Map([[ENV, env]]));
    return (await send<AppConfig>("GET", "config")).body.chatAvailable;
  };
  expect(await available({})).toBe(false);
  expect(await available({ CHAT_MODEL: "google:gemini-3.5-flash-lite", GOOGLE_GENERATIVE_AI_API_KEY: "key" })).toBe(true);
});

test("a body without messages is rejected with 400", async () => {
  const response = await postChat({ text: "hi" }, { deps: createDeps(), model: scriptedModel([]) });

  expect(response.status).toBe(400);
  expect(await response.json()).toEqual({ error: expect.any(String) });
});

function chatRequest(messages: { role: string; parts: { type: string; text: string }[] }[]) {
  return { id: "chat-1", messages };
}

function customerSays(text: string) {
  return { id: crypto.randomUUID(), role: "user", parts: [{ type: "text", text }] };
}

function assistantSaid(text: string) {
  return { id: crypto.randomUUID(), role: "assistant", parts: [{ type: "text", text }] };
}

test("a chat of more than 60 messages is rejected before the model is called", async () => {
  const model = scriptedModel([says("Hello."), says("Hello.")]);
  const history = (count: number) => Array.from({ length: count }, (_, index) => customerSays(`Question ${index + 1}`));

  const atLimit = await postChat(chatRequest(history(MAX_MESSAGES)), { deps: createDeps(), model });
  const over = await postChat(chatRequest(history(MAX_MESSAGES + 1)), { deps: createDeps(), model, language: "en" });
  await atLimit.text();

  expect(MAX_MESSAGES).toBe(60);
  expect(atLimit.status).toBe(200);
  expect(over.status).toBe(400);
  expect(await over.json()).toEqual({ error: expect.stringContaining("more than 60 messages") });
  expect(model.doStreamCalls).toHaveLength(2);
});

test("a customer message of more than 4,000 characters is rejected before the model is called", async () => {
  const model = scriptedModel([says("Hello."), says("Hello."), says("Hello.")]);

  const atLimit = await postChat(chatRequest([customerSays("a".repeat(MAX_TEXT_PART_CHARS))]), { deps: createDeps(), model });
  const over = await postChat(chatRequest([customerSays("Hi"), customerSays("a".repeat(MAX_TEXT_PART_CHARS + 1))]), {
    language: "en",
    deps: createDeps(),
    model,
  });
  const longAnswer = await postChat(
    chatRequest([customerSays("Hi"), assistantSaid("a".repeat(MAX_TEXT_PART_CHARS + 1)), customerSays("And toner?")]),
    { deps: createDeps(), model },
  );
  await atLimit.text();
  await longAnswer.text();

  expect(MAX_TEXT_PART_CHARS).toBe(4000);
  expect(atLimit.status).toBe(200);
  expect(longAnswer.status).toBe(200);
  expect(over.status).toBe(400);
  expect(await over.json()).toEqual({ error: expect.stringContaining("longer than 4000 characters") });
  expect(model.doStreamCalls).toHaveLength(4);
});

test("the first step after a customer message must be a tool call, the next one is free, and noLookup is not recorded", async () => {
  const model = scriptedModel([callsTool("call-1", "noLookup", { reason: "greeting_or_thanks" }), says("Dzień dobry.")]);
  const { chat, settled } = openChat(model);
  await chat.sendMessage({ text: "Dzień dobry" });
  await settled(1);

  expect(model.doStreamCalls.map((call) => call.toolChoice?.type)).toEqual(["required", "auto"]);
  expect(turnsFromMessages(chat.messages).map((turn) => turn.type)).toEqual(["message", "message"]);
});

test("noLookup names the products we sell when the customer's message has any", async () => {
  const execute = createNoLookup(createWorldDeps("2026-12-17").inventory).execute!;
  const ask = (text: string) => execute({ reason: "outside_scope" }, { toolCallId: "t", messages: [{ role: "user", content: text }], context: {} });
  expect(JSON.stringify(await ask("Biorę 2 laminatory. Co jeszcze się przyda?"))).toContain("Laminator A4");
  expect(JSON.stringify(await ask("Macie przebijak?"))).toContain("DSK-PCH-30: Dziurkacz");
  const thanks = await execute({ reason: "greeting_or_thanks" }, { toolCallId: "t", messages: [{ role: "user", content: "Dziękuję" }], context: {} });
  expect(thanks).not.toHaveProperty("weSell");
});

test("a search that finds nothing shows the model what we sell, and the panel only the empty result", async () => {
  const model = scriptedModel([callsTool("call-1", "findProducts", { query: "przebijak" }), says("Mamy dziurkacz.")]);
  const { chat, settled } = openChat(model, createWorldDeps("2026-12-17"));
  await chat.sendMessage({ text: "Macie przebijak?" });
  await settled(1);

  expect(JSON.stringify(model.doStreamCalls[1]?.prompt)).toContain("DSK-PCH-30: Dziurkacz");
  expect(turnsFromMessages(chat.messages).find((turn) => turn.type === "tool")).toMatchObject({ output: { matches: [] } });
});

test("a step that ends without a word is asked for once more, so the customer always gets an answer", async () => {
  const silent: Chunks = [{ type: "finish", finishReason: { unified: "stop", raw: undefined }, usage }];
  const model = scriptedModel([callsTool("call-1", "checkAvailability", { product: "segregator 7,5 cm" }), silent, says("Mamy segregatory.")]);
  const { chat, settled } = openChat(model, createWorldDeps("2026-12-17"));
  await chat.sendMessage({ text: "Macie segregatory 7,5 cm?" });
  await settled(1);

  expect(model.doStreamCalls).toHaveLength(3);
  expect(JSON.stringify(model.doStreamCalls[2]?.prompt.at(-1))).toContain("your last turn was empty");
  expect(turnsFromMessages(chat.messages).at(-1)).toMatchObject({ speaker: "assistant", text: "Mamy segregatory." });
  expect(JSON.stringify(chat.messages)).not.toContain("your last turn was empty");
});

test("the model is told to answer in English only when the customer writes in English", async () => {
  for (const [text, english] of [
    ["Hi, do you have A3 copy paper? We need 12 reams.", true],
    ["Toner do HP LaserJet Pro M404dn, 3 sztuki.", false],
    ["Nasz NIP to 5261040828", false],
    ["Poprosze to samo co ostatnio", false],
    ["Do kiedy to dojdzie?", false],
    ["Hello, I need 5 binders. Please deliver to ul. Świętej Gertrudy 5, 31-046 Kraków.", true],
  ] as const) {
    const model = scriptedModel([says("OK")]);
    const { chat, settled } = openChat(model);
    await chat.sendMessage({ text });
    await settled(1);
    expect(JSON.stringify(model.doStreamCalls[0]?.prompt[0]).includes("This customer writes in English")).toBe(english);
  }
});

test("when the second try is silent or fails, the error is logged and the customer gets an error, not a blank answer", async () => {
  const silent: Chunks = [{ type: "finish", finishReason: { unified: "stop", raw: undefined }, usage }];
  for (const secondFails of [false, true]) {
    const model = scriptedModel([callsTool("call-1", "noLookup", { reason: "greeting_or_thanks" }), silent, silent]);
    const doStream = model.doStream.bind(model);
    let calls = 0;
    model.doStream = async (options) => {
      calls += 1;
      if (secondFails && calls === 3) throw new Error("429 quota");
      return doStream(options);
    };
    const errors: unknown[] = [];
    const request = { id: "chat", messages: [customerSays("Dzień dobry")] };
    let saved = 0;
    const response = await postChat(request, {
      language: "en",
      model,
      deps: createWorldDeps("2026-12-17"),
      onError: (error) => errors.push(error),
      onConversation: () => (saved += 1),
    });
    expect(await response.text()).toContain("could not finish this answer");
    expect(errors.map(String)).toEqual([secondFails ? "Error: 429 quota" : "Error: The model gave no answer twice"]);
    expect(saved).toBe(0);
  }
});

test("noLookup is offered only in the first step, and the last step can only answer", async () => {
  const again = (id: number) => callsTool(`call-${id}`, "checkAvailability", { product: "segregator 7,5 cm" });
  const model = scriptedModel([callsTool("call-1", "noLookup", { reason: "greeting_or_thanks" }), ...[2, 3, 4, 5, 6, 7].map(again), says("Mamy segregatory.")]);
  const { chat, settled } = openChat(model, createWorldDeps("2026-12-17"));
  await chat.sendMessage({ text: "Dzień dobry" });
  await settled(1);

  const offered = model.doStreamCalls.map((call) => (call.tools ?? []).some((item) => item.name === "noLookup"));
  expect(offered).toEqual([true, ...Array(7).fill(false)]);
  expect(model.doStreamCalls.at(-1)?.toolChoice?.type).toBe("none");
  expect(turnsFromMessages(chat.messages).at(-1)).toMatchObject({ speaker: "assistant", text: "Mamy segregatory." });
});

test("skills reach the system prompt only when this server was told to accept them", async () => {
  const skills = [{ id: "brutto", version: 1, name: "Brutto", description: "ceny", content: "Podawaj też cenę brutto." }];
  const systemWith = async (env: Record<string, string>) => {
    const model = scriptedModel([says("Dzień dobry.")]);
    const request = { messages: [customerSays("Dzień dobry")], skills };
    await (await postChat(request, { deps: createDeps(), model, env })).text();
    return JSON.stringify(model.doStreamCalls[0]!.prompt.filter(({ role }) => role === "system"));
  };

  expect(await systemWith({})).not.toContain("Podawaj też cenę brutto.");
  expect(await systemWith({ ACCEPT_SKILLS: "1" })).toContain("Podawaj też cenę brutto.");
});
