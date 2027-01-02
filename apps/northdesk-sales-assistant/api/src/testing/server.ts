import "reflect-metadata";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { Test } from "@nestjs/testing";
import type { AgentTools, OrderRequest } from "../../../shared/types.ts";
import { type LanguageModel, simulateReadableStream } from "ai";
import { MockLanguageModelV4 } from "ai/test";
import { type AgentDeps, createTools } from "../agent/tools.ts";
import { AppModule } from "../app.module.ts";
import { BACKOFFICE } from "../backoffice/tokens.ts";
import { APP_OPTIONS, configureApp, listen } from "../core/configureApp.ts";
import { CHAT_MODEL, CLOCK, ENV, type Env } from "../core/tokens.ts";
import type { ResolvedModel } from "../llm.ts";
import { callsTool, callsTools, says } from "../scenarios/scriptedModel.ts";

type Asked = AgentTools["requestOrder"]["input"];

/** Northdesk over HTTP with its own data, for the tests of an app that asks it. An order goes the way of the chat, but without a model. */
export async function startNorthdesk({ env, port = 0, now = () => new Date(), chat }: { env: Env; port?: number; now?: () => Date; chat?: LanguageModel }) {
  const building = Test.createTestingModule({ imports: [AppModule] }).overrideProvider(ENV).useValue(env).overrideProvider(CLOCK).useValue(now);
  if (chat) building.overrideProvider(CHAT_MODEL).useValue({ ok: true, model: chat, spec: "test:model" } satisfies ResolvedModel);
  const testing = await building.compile();
  const app = testing.createNestApplication<NestExpressApplication>({ ...APP_OPTIONS, logger: false });
  configureApp(app);
  await listen(app, port);
  const deps = app.get<AgentDeps>(BACKOFFICE);
  return {
    url: await app.getUrl(),
    async order(input: Asked, sentBy?: string): Promise<Pick<OrderRequest, "id">> {
      const execute = createTools(deps, undefined, now(), { sentBy }).requestOrder.execute as unknown as (input: Asked, options: object) => Promise<AgentTools["requestOrder"]["output"]>;
      return (await execute(input, { toolCallId: crypto.randomUUID(), messages: [], context: {} })).request;
    },
    stop: () => app.close(),
  };
}

const EMAIL = "marek.wilk@wilk-consulting.example.com";
const RECENT = /ostatnie zamówienia/i;
/**
 * Whatever a customer writes, it looks up the same account and paper and asks for an order of as many reams as they
 * said, or 20. After the click it says what became of the order, and asked about recent orders it looks them up.
 */
const chat = new MockLanguageModelV4({
  doStream: async ({ prompt }) => {
    const asked = prompt.flatMap(({ role, content }) => (role === "user" ? content.flatMap((part) => (part.type === "text" ? [part.text] : [])) : []));
    const results = (messages: typeof prompt) => messages.flatMap(({ role, content }) => (role === "tool" ? content.flatMap((part) => (part.type === "tool-result" ? [part] : [])) : []));
    const all = results(prompt);
    const now = results(prompt.slice(prompt.findLastIndex(({ role }) => role === "user")));
    const answer = (tool: string) => now.findLast(({ toolName }) => toolName === tool)?.output;
    const [order, recent] = [answer("requestOrder"), answer("getRecentOrders")];
    const quantity = Number(/(\d+) ryz/.exec(asked.join(" "))?.[1] ?? 20);
    const chunks = order ? says(order.type === "execution-denied" ? "Dobrze, nic nie wysyłam. Co zmienić w zamówieniu?" : "Prośba o zamówienie jest wysłana. Northdesk potwierdzi ją i termin.")
      : recent ? says(`Otwarte prośby: ${[...new Set(JSON.stringify(recent).match(/OR-\w+/g))].join(", ") || "żadnej"}.`)
      : RECENT.test(asked.at(-1) ?? "") ? callsTool("getRecentOrders", { customerId: "CUS-0000", proof: EMAIL })
      : all.some(({ toolName }) => toolName === "requestOrder") ? (answer("noLookup") ? says("W czym jeszcze pomóc?") : callsTool("noLookup", { reason: "greeting_or_thanks" }))
      : all.some(({ toolName }) => toolName === "identifyCustomer") ? callsTool("requestOrder", { customerId: "CUS-0000", proof: EMAIL, delivery: { accountAddress: true }, lines: [{ sku: "PAP-A4-R80", quantity }] } satisfies Asked)
      : callsTools([["identifyCustomer", { email: EMAIL }], ["checkAvailability", { product: "papier z recyklingu A4 80 g", quantity }]]);
    return { stream: simulateReadableStream({ chunks }) };
  },
});

if (import.meta.main) {
  const { order, stop } = await startNorthdesk({ env: process.env, port: Number(process.env.PORT), chat });
  await order({
    customerId: "CUS-0005",
    proof: "piotr.modrzew@amber-quay-logistics.example.com",
    delivery: { accountAddress: true },
    lines: [{ sku: "PAP-A4-080", quantity: 20 }, { sku: "WRI-PM-BLK", quantity: 3 }],
  });
  process.once("SIGTERM", () => void stop().then(() => process.exit(0)));
}
