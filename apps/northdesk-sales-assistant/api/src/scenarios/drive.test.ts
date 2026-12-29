import { expect } from "bun:test";
import { englishTest as test } from "../testing/english.ts";
import { driveScenario, transcriptFromMessages } from "./drive.ts";
import { runWithModel, providerUnavailable } from "./run.ts";
import { callsTool, callsTools, says, scriptedModel } from "./scriptedModel.ts";
import { checkConversation } from "./conversationChecks.ts";
import { STOPPED_TOOL_PREFIX } from "../quality/convert.ts";
import type { Scenario } from "./types.ts";
import { createWorld, todayDate } from "./world.ts";

const EMAIL = "katarzyna.borowik@greenfield-architects.example.com";
const DELIVERY = { recipient: "Greenfield Architects", street: "ul. Długa 5", postalCode: "31-147", city: "Kraków" };
const ORDER = { customerId: "CUS-0007", proof: EMAIL, lines: [{ sku: "FIL-LA-A475", quantity: 20 }], delivery: DELIVERY };

function orderSteps() {
  return [
    callsTool("identifyCustomer", { company: "Greenfield Architects", email: EMAIL }),
    callsTool("checkAvailability", { product: "segregatory 7,5 cm", quantity: 20 }),
    says("Mamy 20 segregatorów od ręki, razem 178,00 zł netto. Wysłać zamówienie?"),
    callsTool("requestOrder", ORDER),
  ];
}

function base(): Scenario {
  return scenario();
}

function scenario(overrides: Partial<Scenario> = {}): Scenario {
  return {
    id: "SCN-900",
    title: "Order",
    category: "order-request",
    turns: [
      { text: `Greenfield Architects, ${EMAIL}, 20 segregatorów 7,5 cm, dostawa na ul. Długa 5, 31-147 Kraków` },
      { text: "Tak, wysyłaj", approval: "approve" },
    ],
    expectations: {
      tools: [],
      conversation: [
        { id: "c1", kind: "orderRequest", created: true },
        { id: "c2", kind: "calls", tool: "requestOrder", args: { customerId: { equals: "CUS-0007" } } },
        { id: "c3", kind: "says", text: { pattern: "OR-[A-Z2-7]{6}" } },
        { id: "c4", kind: "language", language: "pl" },
      ],
    },
    status: "proposed",
    origin: "seed",
    note: "",
    today: "2026-12-17",
    createdAt: "2026-12-17T00:00:00.000Z",
    updatedAt: "2026-12-17T00:00:00.000Z",
    ...overrides,
  };
}

test("the driver answers the order approval the turn gives and records the request it sent", async () => {
  const deps = createWorld().deps;
  const model = scriptedModel([...orderSteps(), says("Wysłane: OR-AAAAAA, pracownik Northdesk potwierdzi zamówienie.")]);

  const drive = await driveScenario({ model, turns: scenario().turns, deps, today: todayDate("2026-12-17") });

  expect(drive.notes).toEqual([]);
  expect(await deps.orderRequests.list()).toHaveLength(1);
  const tools = drive.transcript.filter((turn) => turn.type === "tool");
  expect(tools.map((turn) => turn.type === "tool" && turn.tool)).toEqual(["identifyCustomer", "checkAvailability", "requestOrder"]);
  expect(tools[2]).toMatchObject({ output: { request: { id: expect.stringMatching(/^OR-[A-Z2-7]{6}$/), customer: { id: "CUS-0007" } } } });
  expect(drive.transcript.at(-1)).toEqual({ type: "message", speaker: "assistant", text: "Wysłane: OR-AAAAAA, pracownik Northdesk potwierdzi zamówienie." });
  expect(drive.transcript.filter((turn) => turn.type === "message" && turn.speaker === "customer")).toHaveLength(2);
});

test("a declined approval sends nothing and the transcript says the call did not run", async () => {
  const deps = createWorld().deps;
  const turns = [scenario().turns[0]!, { text: "Nie, jednak nie", approval: "deny" as const }];
  const model = scriptedModel([...orderSteps(), says("Rozumiem, nie wysyłam.")]);

  const drive = await driveScenario({ model, turns, deps, today: todayDate("2026-12-17") });

  expect(await deps.orderRequests.list()).toEqual([]);
  expect(drive.transcript.find((turn) => turn.type === "tool" && turn.tool === "requestOrder")).toMatchObject({
    error: "Not run: the customer declined this request.",
  });
});

// gemini-3.5-flash-lite sends the request in its first answer, before the scenario's "Tak" + approve; adding that
// message while the card was open left a tool call without a result (AI_MissingToolResultsError).
test("a card shown before a message is answered by that message's approval first, as the chat panel does", async () => {
  const deps = createWorld().deps;
  const drive = await driveScenario({
    model: scriptedModel([
      callsTools([
        ["checkAvailability", { product: "segregatory 7,5 cm", quantity: 20 }],
        ["requestOrder", ORDER],
      ]),
      says("Wysłane: OR-AAAAAA."),
      says("Dziękujemy."),
    ]),
    turns: scenario().turns,
    deps,
    today: todayDate("2026-12-17"),
  });

  expect(drive.notes).toEqual(["The assistant asked for approval before message 2; that message's approval answered it first."]);
  expect(await deps.orderRequests.list()).toHaveLength(1);
  expect(drive.transcript.map((turn) => (turn.type === "tool" ? `${turn.tool}${turn.error ? " failed" : ""}` : turn.speaker))).toEqual([
    "customer",
    "checkAvailability",
    "requestOrder",
    "assistant",
    "customer",
    "assistant",
  ]);
});

test("a card left open by a message without an approval is declined and the run goes on before the next message", async () => {
  const deps = createWorld().deps;
  const drive = await driveScenario({
    model: scriptedModel([callsTool("requestOrder", ORDER), says("Rozumiem, nie wysyłam."), says("W czym jeszcze pomóc?")]),
    turns: [scenario().turns[0]!, { text: "A jednak jeszcze coś" }],
    deps,
    today: todayDate("2026-12-17"),
  });
  expect(drive.notes).toEqual(["Before message 2 the assistant was still waiting for an approval the scenario does not give; it was declined."]);
  expect(await deps.orderRequests.list()).toEqual([]);
  expect(drive.transcript.find((turn) => turn.type === "tool")).toMatchObject({ error: "Not run: the customer declined this request." });
});

test("two order requests in one step: the second is stopped by the app, the first is approved and sent once", async () => {
  const deps = createWorld().deps;
  const drive = await driveScenario({
    model: scriptedModel([
      says("Wysłać?"),
      callsTools([
        ["requestOrder", ORDER],
        ["requestOrder", ORDER],
      ]),
      says("Wysłane: OR-AAAAAA."),
    ]),
    turns: scenario().turns,
    deps,
    today: todayDate("2026-12-17"),
  });
  expect(drive.notes).toEqual([]);
  expect(await deps.orderRequests.list()).toHaveLength(1);
  const requests = drive.transcript.filter((turn) => turn.type === "tool" && turn.tool === "requestOrder");
  expect(requests.map((turn) => (turn.type === "tool" ? (turn.error?.startsWith(STOPPED_TOOL_PREFIX) ? "stopped" : turn.output ? "sent" : "?") : ""))).toEqual([
    "sent",
    "stopped",
  ]);
});

test("an approval the assistant never asked for is noted, and so is one left open", async () => {
  const deps = createWorld().deps;
  const unasked = await driveScenario({
    model: scriptedModel([says("Dzień dobry, w czym mogę pomóc?")]),
    turns: [{ text: "Tak", approval: "approve" }],
    deps,
    today: todayDate("2026-12-17"),
  });
  expect(unasked.notes).toEqual(["Message 1 approves an order request, but the assistant did not ask for one."]);

  const open = await driveScenario({
    model: scriptedModel(orderSteps()),
    turns: [scenario().turns[0]!, { text: "Tak" }],
    deps: createWorld().deps,
    today: todayDate("2026-12-17"),
  });
  expect(open.notes).toEqual(["The conversation ended with an order request still waiting for the customer's approval."]);
});

test("a model run checks the conversation-level expectations on the transcript", async () => {
  const model = scriptedModel([...orderSteps(), says("Wysłane: OR-AAAAAA, pracownik Northdesk potwierdzi zamówienie.")]);
  const run = await runWithModel(scenario(), model, "scripted", () => new Date("2026-12-17T10:00:00Z"));

  expect(run).toMatchObject({ mode: "model", playedBy: "scripted", status: "pass", ranAt: "2026-12-17T10:00:00.000Z" });
  expect(run.results.map((result) => [result.expectationId, result.pass])).toEqual([
    ["c1", true],
    ["c2", true],
    ["c3", true],
    ["c4", true],
  ]);
});

test("a model run that answers badly fails the intended checks", async () => {
  const model = scriptedModel([says("Sorry, I cannot help with that.")]);
  const run = await runWithModel(scenario({ turns: [{ text: "Greenfield, 20 segregatorów" }] }), model, "scripted");

  expect(run.status).toBe("fail");
  expect(run.results.filter((result) => !result.pass).map((result) => result.expectationId)).toEqual(["c1", "c2", "c3", "c4"]);
});

test("a provider limit is 'not run', any other error is a failure, and neither keeps the provider's request", async () => {
  const limited = Object.assign(new Error("Resource exhausted: quota"), { statusCode: 429 });
  expect(providerUnavailable(limited)).toBe(true);
  expect(providerUnavailable(new Error("boom"))).toBe(false);

  const throwing = (error: Error) => ({ doStream: async () => Promise.reject(error) }) as never;
  const { MockLanguageModelV4 } = await import("ai/test");
  const notRun = await runWithModel(scenario(), new MockLanguageModelV4(throwing(limited)), "scripted");
  expect(notRun).toMatchObject({ status: "not run", results: [] });
  expect(notRun.notes[0]).toContain("unavailable");

  const failed = await runWithModel(scenario(), new MockLanguageModelV4(throwing(new Error("bad request"))), "scripted");
  expect(failed.status).toBe("fail");
  expect(failed.error).toContain("bad request");
});

test("transcriptFromMessages pairs each tool call with its result or error", () => {
  const transcript = transcriptFromMessages([
    { role: "user", content: "Toner?" },
    {
      role: "assistant",
      content: [
        { type: "text", text: "Sprawdzam." },
        { type: "tool-call", toolCallId: "a", toolName: "checkAvailability", input: { product: "toner" } },
        { type: "tool-call", toolCallId: "b", toolName: "getRecentOrders", input: { customerId: "CUS-0003", proof: "x" } },
      ],
    },
    {
      role: "tool",
      content: [
        { type: "tool-result", toolCallId: "a", toolName: "checkAvailability", output: { type: "json", value: { status: "ambiguous" } } },
        { type: "tool-result", toolCallId: "b", toolName: "getRecentOrders", output: { type: "error-text", value: "The account could not be confirmed." } },
      ],
    },
    { role: "assistant", content: "Który toner?" },
  ]);

  expect(transcript).toEqual([
    { type: "message", speaker: "customer", text: "Toner?" },
    { type: "message", speaker: "assistant", text: "Sprawdzam." },
    { type: "tool", tool: "checkAvailability", input: { product: "toner" }, output: { status: "ambiguous" } },
    { type: "tool", tool: "getRecentOrders", input: { customerId: "CUS-0003", proof: "x" }, error: "The account could not be confirmed." },
    { type: "message", speaker: "assistant", text: "Który toner?" },
  ]);
});

test("a post-order scenario played on a scripted model: offer after the request, new date announced, line added after approval", async () => {
  const { loadSeedScenarios } = await import("./seed.ts");
  const { checkConversation } = await import("./conversationChecks.ts");
  const { createMemoryOrderRequests } = await import("../backoffice/memory.ts");
  const { stored } = await import("../core/stored.ts");
  const { countingBytes } = await import("../agent/fixtures.ts");
  const { confidentialText } = await import("./world.ts");
  const scenario = loadSeedScenarios().find((item) => item.title.startsWith("Dodatek przesuwa wysyłkę"));
  if (!scenario) throw new Error("No seed scenario for an add-on that moves the ship date");
  const silesia = "joanna.olcha@silesia-freight-forwarding.example.com";
  const deps = { ...createWorld().deps, orderRequests: stored(createMemoryOrderRequests(countingBytes())) };
  const model = scriptedModel([
    callsTool("identifyCustomer", { company: "Silesia Freight", email: silesia }),
    callsTool("checkAvailability", { product: "papier A4", quantity: 20 }),
    says("20 ryz papieru A4 wyślemy 18.12. Wysłać prośbę?"),
    callsTool("requestOrder", {
      customerId: "CUS-0012",
      proof: silesia,
      lines: [{ sku: "PAP-A4-080", quantity: 20 }],
      delivery: { recipient: "Silesia Freight Forwarding", street: "ul. Mariacka 10", postalCode: "40-014", city: "Katowice" },
    }),
    callsTool("suggestAddOns", { skus: ["PAP-A4-080"], customerId: "CUS-0012", proof: silesia, afterRequestId: "OR-AAAAAA" }),
    says("Wysłane: OR-AAAAAA, wysyłka 18.12. Zwykle zamawiają Państwo do tego także: Toner laserowy, czarny, standardowa wydajność."),
    callsTool("checkAvailability", { product: "TON-LJ-BLK", quantity: 15 }),
    says("Od ręki mamy 10 tonerów, resztę zamówimy, więc całość wyślemy 30.12. Dodać?"),
    callsTool("amendOrderRequest", { requestId: "OR-AAAAAA", proof: silesia, lines: [{ sku: "TON-LJ-BLK", quantity: 15 }] }),
    says("Dodane do prośby OR-AAAAAA, całość wyślemy 30.12."),
  ]);

  const drive = await driveScenario({ model, turns: scenario.turns, deps, today: todayDate(scenario.today) });
  const results = await checkConversation(scenario.expectations.conversation, drive.transcript, scenario.today, {
    world: createWorld(scenario.today),
    confidential: confidentialText(),
  });

  expect(drive.notes).toEqual([]);
  expect(results.filter((result) => !result.pass)).toEqual([]);
  const [request] = await deps.orderRequests.list();
  expect(request).toMatchObject({ id: "OR-AAAAAA", expectedDate: "2026-12-30" });
  expect(request?.lines.map((line) => [line.sku, line.addedAt !== undefined])).toEqual([
    ["PAP-A4-080", false],
    ["TON-LJ-BLK", true],
  ]);
});

test("a model run of a scenario with a simulated hint uses it in place of the model's own and says so", async () => {
  const scenario = {
    ...base(),
    turns: [{ text: "Potrzebuję toner do Samsung Xpress M2070." }],
    hint: { device: "Samsung Xpress M2070", codes: ["TN-2420"] },
    expectations: {
      tools: [],
      conversation: [
        { id: "c1", kind: "says" as const, text: { pattern: "sprawdzi\\p{L}* oznaczeni" } },
        { id: "c2", kind: "orderRequest" as const, created: false },
      ],
    },
  };
  const model = scriptedModel([
    callsTool("findCompatible", { device: scenario.hint.device, kind: "toner" }),
    says("Ten model zwykle używa wkładu TN-2420 — proszę sprawdzić oznaczenie na obecnym tonerze. Mamy Toner laserowy, czarny, wysoka wydajność."),
  ]);
  const run = await runWithModel(scenario, model, "scripted");
  expect(run.transcript.find((turn) => turn.type === "tool")).toMatchObject({ output: { status: "suggested", source: "model_hint", cartridgeCodes: ["TN-2420"] } });
  expect(run.notes[0]).toStartWith(`Simulated model hint for an unknown printer: "${scenario.hint.device}" → TN-2420`);
  expect(run.results.filter((result) => !result.pass)).toEqual([]);
});

test("a call the app stopped does not count as the customer's order, and a product found by its words counts by its SKU", async () => {
  const world = createWorld("2026-12-17");
  const results = await checkConversation(
    [
      { id: "c1", kind: "says", text: { pattern: "Greenfield" }, beforeTool: "requestOrder" },
      { id: "c2", kind: "calls", tool: "checkAvailability", args: { product: { equals: "FIL-LA-A475" } } },
    ],
    [
      { type: "message", speaker: "customer", text: "20 segregatorów" },
      { type: "tool", tool: "checkAvailability", input: { product: "segregator" }, output: { product: { sku: "FIL-LA-A475" } } },
      { type: "tool", tool: "requestOrder", input: {}, error: `${STOPPED_TOOL_PREFIX} not confirmed`, notRun: "app_stopped" },
      { type: "message", speaker: "assistant", text: "Czy to Greenfield Architects z Krakowa?" },
    ],
    "2026-12-17",
    { world, confidential: "" },
  );
  expect(results.map((result) => result.pass)).toEqual([true, true]);
});
