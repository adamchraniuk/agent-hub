import { expect, test } from "bun:test";
import { simulateReadableStream, type ModelMessage } from "ai";
import { MockLanguageModelV4 } from "ai/test";
import { inLanguage } from "language/server";
import type { AgentTools, Conversation } from "../../shared/types.ts";
import { createDeps as createFixtureDeps } from "./agent/fixtures.ts";
import { createOrderApproval } from "./agent/orderApproval.ts";
import { claimsOutage } from "./falseOutage.ts";
import { replayConversation } from "./flow/replay.ts";
import { describesSame, describeToolExpectation } from "./scenarios/describe.ts";
import { loadSeedScenarios } from "./scenarios/seed.ts";
import { customerLanguage } from "./scenarios/text.ts";
import { createDeps } from "./scenarios/world.ts";
import { openApp, postChat } from "./testing/app.ts";

type ModelStream = Awaited<ReturnType<MockLanguageModelV4["doStream"]>>["stream"];
type Chunk = ModelStream extends ReadableStream<infer Part> ? Part : never;

const usage = {
  inputTokens: { total: 1, noCache: 1, cacheRead: undefined, cacheWrite: undefined },
  outputTokens: { total: 1, text: 1, reasoning: undefined },
};

/** Looks at the orders of a customer who gave no right proof, then answers. */
function refusedModel() {
  let step = 0;
  return new MockLanguageModelV4({
    doStream: async () => ({
      stream: simulateReadableStream<Chunk>({
        chunkDelayInMs: 1,
        chunks:
          step++ === 0
            ? [
                { type: "tool-call", toolCallId: "call-1", toolName: "getRecentOrders", input: JSON.stringify({ customerId: "CUS-0001", proof: "nope" }) },
                { type: "finish", finishReason: { unified: "tool-calls", raw: undefined }, usage },
              ]
            : [
                { type: "text-start", id: "t" },
                { type: "text-delta", id: "t", delta: "OK" },
                { type: "text-end", id: "t" },
                { type: "finish", finishReason: { unified: "stop", raw: undefined }, usage },
              ],
      }),
    }),
  });
}

test("errors follow the language of the request", async () => {
  const wrong = { countedOnHand: -1 };
  const answers = await Promise.all(
    (["pl", "en"] as const).map(async (language) => {
      const { send, request } = await openApp(new Map(), [], language);
      const cookie = await request("GET", "flow/conversations/none", undefined, undefined, { cookie: "agent-hub.language=en" });
      return [
        (await send<{ error: string }>("POST", "stock-requests/none/resolve", wrong)).body.error,
        (await send<{ error: string }>("GET", "flow/conversations/none")).body.error,
        ((await cookie.json()) as { error: string }).error,
      ];
    }),
  );
  const [polish, english] = answers;
  expect(polish![1]).toContain("Nie znaleziono");
  expect(polish![0]).not.toBe(english![0]);
  expect(english!.join(" ")).not.toMatch(/[ąćęłńóśźż]/i);
  expect(polish![2]).toBe(english![2]!);
});

test("a refusal inside the chat stream keeps the language of the request, also after a large body", async () => {
  const talk = (text: string, role: "user" | "assistant" = "user", id = text.slice(0, 9)) => ({ id, role, parts: [{ type: "text", text }] });
  const messages = [
    ...Array.from({ length: 40 }, (_, index) => talk("toner ".repeat(500), index % 2 ? "assistant" : "user", `m${index}`)),
    talk("Please show my last orders"),
  ];
  const [polish, english] = await Promise.all(
    (["pl", "en"] as const).map(async (language) =>
      (await postChat({ id: "chat", messages }, { language, model: refusedModel(), deps: createFixtureDeps() })).text(),
    ),
  );
  expect(polish).toContain("Nie udało się potwierdzić konta");
  expect(english).toContain("We could not confirm the account");
  expect(english).not.toContain("Nie udało się");
});

test("the answer follows the message and the refusal on the card follows the screen, when the two differ", async () => {
  for (const [screen, text, english, refusal] of [
    ["pl", "Please show my last orders", true, "Nie udało się potwierdzić konta"],
    ["en", "Proszę pokazać moje ostatnie zamówienia", false, "We could not confirm the account"],
  ] as const) {
    const model = refusedModel();
    const messages = [{ id: "m1", role: "user", parts: [{ type: "text", text }] }];
    const stream = await (await postChat({ id: "chat", messages }, { language: screen, model, deps: createFixtureDeps() })).text();
    expect(stream).toContain(refusal);
    expect([...stream.matchAll(/"type":"text-delta".*?"delta":"(.*?)"/g)].map((match) => match[1]).join("")).toBe("OK");
    expect(model.doStreamCalls).toHaveLength(2);
    for (const { prompt } of model.doStreamCalls) {
      const instructions = JSON.stringify(prompt[0]);
      expect(instructions).toContain("Answer in the language of the customer's last message");
      expect(instructions.includes("This customer writes in English")).toBe(english);
    }
  }
});

test("the replay of a conversation names its steps in the reader's language", () => {
  const conversation: Conversation = {
    id: "CHAT-1",
    title: "A3",
    source: "chat",
    kind: "customer_chat",
    startedAt: "2026-12-17T10:00:00Z",
    turns: [
      { type: "message", speaker: "customer", text: "Do you have A3 paper?" },
      { type: "tool", tool: "checkAvailability", input: { product: "A3 paper" }, output: { status: "available" } },
      { type: "message", speaker: "assistant", text: "Yes, we do." },
    ],
  };
  const titles = (["pl", "en"] as const).map((language) => inLanguage(language, () => replayConversation(conversation).steps.map((step) => step.title).join(" ")));
  expect(titles[0]).not.toBe(titles[1]!);
  expect(titles[1]).not.toMatch(/[ąćęłńóśźż]/i);
});

test("the customer's words decide the language, not names, addresses or product codes", () => {
  expect(customerLanguage("Hi, do you have A3 copy paper?")).toBe("en");
  for (const text of ["I need 30 reams of A4 paper", "Do you have A4 75 mm lever arch files?", "What do people usually buy with toner?", "Show my recent orders", "Please show my last orders"]) {
    expect(customerLanguage(text)).toBe("en");
  }
  expect(customerLanguage("Please deliver it to ul. Świętej Gertrudy 5, 31-046 Kraków.")).toBe("en");
  expect(customerLanguage("Czy macie toner do HP LaserJet Pro?")).toBe("pl");
  expect(customerLanguage("zeszyty i długopisy mamy. a Harbourlight ze Szczecina też od was bierze?")).toBe("pl");
  expect(customerLanguage("OK")).toBeUndefined();
  const wrong = loadSeedScenarios().flatMap((scenario) => {
    const answers = scenario.expectations.conversation.find((item) => item.kind === "language");
    if (answers?.kind !== "language") return [];
    const other = answers.language === "pl" ? "en" : "pl";
    return scenario.turns.filter((turn) => customerLanguage(turn.text) === other).map((turn) => `${scenario.id}: ${turn.text}`);
  });
  expect(wrong).toEqual([]);
});

const TODAY = new Date("2026-12-17T10:00:00Z");
const EMAIL = "zakupy@greenfield-architects.example.com";
const DELIVERY = { recipient: "Greenfield Architects", street: "ul. Długa 5", postalCode: "31-147", city: "Kraków" };
const says = (role: "user" | "assistant", text: string) => ({ role, content: text }) as ModelMessage;

function decide(line: { sku: string; quantity: number }, messages: ModelMessage[]) {
  const input: AgentTools["requestOrder"]["input"] = { customerId: "CUS-0007", customerConfirmed: true, proof: EMAIL, lines: [line], delivery: DELIVERY };
  return createOrderApproval(createDeps("2026-12-17"), TODAY).requestOrder(input, { toolCallId: "call-1", messages });
}
const confirmed = [says("assistant", "Is it Greenfield Architects from Kraków?"), says("user", "Yes, that's us.")];
const details = `Greenfield Architects, Cracow, ${EMAIL}, please deliver to ul. Długa 5, 31-147 Cracow`;

test("the checks before an order understand a customer who writes in English", async () => {
  const binders = { sku: "FIL-LA-A475", quantity: 20 };
  expect(await decide(binders, [says("user", `I need 20 lever arch files, 75 mm. ${details}`), ...confirmed])).toBe("user-approval");
  expect(await decide(binders, [says("user", `I need twenty lever arch files, 75 mm. ${details}`), ...confirmed])).toBe("user-approval");
  expect(await decide(binders, [says("user", `I need some lever arch files, 75 mm. ${details}`), ...confirmed])).toMatchObject({ type: "denied" });

  const pens = { sku: "WRI-BP-BLU", quantity: 1 };
  expect(await decide(pens, [says("user", `10 blue pens, ${details}`), ...confirmed])).toMatchObject({ type: "denied" });
  expect(await decide(pens, [says("user", `1 box of blue pens, ${details}`), ...confirmed])).toBe("user-approval");
});

test("an English word about packs of one product does not explain how another one is sold", async () => {
  const pens = { sku: "WRI-BP-BLU", quantity: 10 };
  expect(await decide(pens, [says("user", `5 reams of A4 paper and 10 blue pens, ${details}`), ...confirmed])).toMatchObject({ type: "denied" });
  expect(await decide(pens, [says("user", `10 blue pens. Please set the delivery to our office. ${details}`), ...confirmed])).toMatchObject({ type: "denied" });
});

test("a toner that waits for its printer is given up only in plain words", async () => {
  const binders = { sku: "FIL-LA-A475", quantity: 20 };
  const answer = (reply: string) => decide(binders, [says("user", `A toner and 20 lever arch files, 75 mm. ${details}`), says("assistant", "Is it Greenfield Architects from Kraków? Please give the printer model or the code on the toner."), says("user", reply)]);
  for (const reply of ["Yes. And don't forget the toner!", "Yes, please do not forget the toner", "Yes, please do not ever forget the toner", "Yes, you must not forget the toner", "Yes, never ever forget the toner", "Yes, I no longer remember the model, I will check", "Yes, leave the toner in the order", "Yes, no need to hurry", "Yes, I don’t need the toner model for that, do I?", "Yes, that's us."])
    expect([reply, await answer(reply)]).toMatchObject([reply, { type: "denied" }]);
  for (const reply of ["Yes, send it without the toner", "Yes, I don't need the toner", "Yes, we no longer need any toner", "Yes, leave out the toner", "Yes, leave the toner out", "Yes, skip it", "Yes, just the rest please"])
    expect([reply, await answer(reply)]).toEqual([reply, "user-approval"]);
});

test("an answer that blames a broken system is recognised in English too", () => {
  expect(claimsOutage("Sorry, our system is temporarily unavailable.")).toBe(true);
  expect(claimsOutage("The A3 paper is not available at the moment.")).toBe(false);
});

test("a saved check stays up to date whichever language it was saved in", () => {
  const expectation = loadSeedScenarios()[0]!.expectations.tools[0]!;
  const describe = (item: typeof expectation) => (say: (pl: string, en: string) => string) => describeToolExpectation(item, undefined, say);
  const saved = (["pl", "en"] as const).map((language) => inLanguage(language, () => describeToolExpectation(expectation)));
  expect(saved[0]).not.toBe(saved[1]!);
  for (const text of saved) {
    expect(describesSame(text, describe(expectation))).toBe(true);
    expect(describesSame(text, describe({ ...expectation, quantity: 41 } as typeof expectation))).toBe(false);
  }
});
