import { describe, expect, test } from "bun:test";
import type { ModelMessage } from "ai";
import type { AgentTools, OrderRequest } from "../../../shared/types.ts";
import { openBackofficeStore } from "../backoffice/databaseStore.ts";
import { callsTool, says, scriptedModel } from "../scenarios/scriptedModel.ts";
import { openChatApp } from "../testing/app.ts";
import { sharedDatabase } from "../testing/programs.ts";
import type { AgentMessage } from "./agent.ts";
import { countingBytes, createDeps, CUSTOMERS, PRODUCTS, STOCK } from "./fixtures.ts";
import { requestOrderForModel } from "./modelOutput.ts";
import { createOrderApproval } from "./orderApproval.ts";
import { type AgentDeps, createTools, type ToolName } from "./tools.ts";

const NOW = new Date("2026-12-15T09:30:00Z");
const OWNER = "office@cus-0001.example.com";
const STRANGER = "jan.nowak@example.com";
const TYPED = { recipient: "Anna Zielny", street: "ul. Lipowa 12/3", postalCode: "15-001", city: "Białystok", phone: "600 100 200" };
const MOVED = { recipient: "Jan Nowak", street: "ul. Polna 7", postalCode: "80-244", city: "Gdańsk", phone: "500 200 300" };
const LINES = [{ sku: "PAP-A3-080", quantity: 2 }];
const FROM_OWNER = { customerId: "CUS-0001", proof: OWNER, delivery: TYPED, lines: LINES };
const FROM_STRANGER = { ...FROM_OWNER, proof: STRANGER, customerConfirmed: true };

async function postgres(): Promise<AgentDeps> {
  const store = await openBackofficeStore((await sharedDatabase())(), { customers: CUSTOMERS, products: PRODUCTS, stock: STOCK }, { randomBytes: countingBytes() });
  return { ...createDeps(), ...store };
}

function toolsOf(deps: AgentDeps) {
  const tools = createTools(deps, undefined, NOW);
  return <Name extends ToolName>(name: Name, input: AgentTools[Name]["input"], toolCallId: string = crypto.randomUUID()) =>
    (tools[name].execute as unknown as (input: unknown, options: object) => Promise<AgentTools[Name]["output"]>)(input, { toolCallId, messages: [], context: {} });
}

const written = (role: "user" | "assistant", content: string): ModelMessage => ({ role, content });

describe.each([
  ["memory", async () => createDeps()],
  ["Postgres", postgres],
] as const)("order requests in %s", (_, open) => {
  test("somebody who names the company and guesses its open request does not get it back", async () => {
    const deps = await open();
    const call = toolsOf(deps);
    const own = await call("requestOrder", FROM_OWNER);
    const guessed = await call("requestOrder", FROM_STRANGER);
    expect(guessed.request.id).not.toBe(own.request.id);
    expect(guessed.alreadyOpen).toBeUndefined();
    expect(JSON.stringify([guessed, requestOrderForModel(guessed)])).not.toContain(OWNER);
    expect(await deps.orderRequests.list()).toHaveLength(2);
  });

  test("each side of a request gets back only what it wrote itself", async () => {
    const deps = await open();
    const call = toolsOf(deps);
    const { request } = await call("requestOrder", FROM_STRANGER);
    expect(request).toMatchObject({ contact: { email: STRANGER }, delivery: TYPED });

    const { openRequests } = await call("getRecentOrders", { customerId: "CUS-0001", proof: OWNER });
    expect(openRequests).toMatchObject([{ id: request.id, delivery: { recipient: "", street: "", postalCode: "", city: "Białystok" } }]);
    const seenByOwner = JSON.stringify(openRequests);
    for (const secret of [STRANGER, TYPED.recipient, TYPED.street, TYPED.postalCode, TYPED.phone]) expect(seenByOwner).not.toContain(secret);

    const amended = await call("amendOrderRequest", { requestId: request.id, proof: OWNER, delivery: MOVED });
    expect(amended.request.delivery).toEqual({ ...MOVED });
    expect(JSON.stringify(amended)).not.toContain(STRANGER);

    const withdrawn = JSON.stringify(await call("cancelOrderRequest", { requestId: request.id, proof: STRANGER }));
    for (const secret of [OWNER, MOVED.recipient, MOVED.street, MOVED.postalCode, MOVED.phone]) expect(withdrawn).not.toContain(secret);
    expect(await deps.orderRequests.get(request.id)).toMatchObject({ contact: { email: STRANGER }, delivery: MOVED });
  });

  test("a proven owner is not told the name on the account", async () => {
    const call = toolsOf(await open());
    const { request } = await call("requestOrder", FROM_OWNER);
    expect(request.contact).toEqual({ email: OWNER });
    expect(Object.keys(request)).not.toContain("click");
  });

  test("the same order asked for again says that nothing new was sent, and a second one can still be sent", async () => {
    const deps = await open();
    const call = toolsOf(deps);
    const first = await call("requestOrder", FROM_OWNER, "click-1");
    expect(first.alreadyOpen).toBeUndefined();
    const repeated = await call("requestOrder", FROM_OWNER, "click-2");
    expect(repeated).toEqual({ request: first.request, alreadyOpen: true });
    const { note } = requestOrderForModel(repeated).value;
    expect(note).toStartWith("Nothing was sent");
    expect(note).toContain("2026-12-15");

    const second = await call("requestOrder", { ...FROM_OWNER, secondRequest: true }, "click-3");
    expect(second.request.id).not.toBe(first.request.id);
    expect(second.alreadyOpen).toBeUndefined();
    const delivered = await Promise.all(Array.from({ length: 6 }, () => call("requestOrder", { ...FROM_OWNER, secondRequest: true }, "click-3")));
    expect(new Set(delivered.map((output) => output.request.id))).toEqual(new Set([second.request.id]));
    expect(delivered.some((output) => output.alreadyOpen)).toBe(false);
    expect(await deps.orderRequests.list()).toHaveLength(2);
  });

  test("a click delivered again makes nothing new after the request was changed or decided", async () => {
    const deps = await open();
    const call = toolsOf(deps);
    const { request } = await call("requestOrder", FROM_OWNER, "click-1");
    await call("amendOrderRequest", { requestId: request.id, proof: OWNER, lines: [{ sku: "WRI-BP-BLU", quantity: 1 }] });
    expect((await call("requestOrder", FROM_OWNER, "click-1")).request.id).toBe(request.id);
    await deps.orderRequests.decide(request.id, "accepted", NOW);
    expect((await call("requestOrder", FROM_OWNER, "click-1")).request).toMatchObject({ id: request.id, status: "accepted" });
    expect(await deps.orderRequests.list()).toHaveLength(1);
    expect((await call("requestOrder", FROM_OWNER, "click-2")).request.id).not.toBe(request.id);
  });

  test("the customer hears about the open request before a card, and gets the card for a second one after they answer", async () => {
    const deps = await open();
    const { request } = await toolsOf(deps)("requestOrder", FROM_OWNER);
    const approval = createOrderApproval(deps, NOW);
    const ask = (input: AgentTools["requestOrder"]["input"], messages: ModelMessage[]) => approval.requestOrder(input, { toolCallId: crypto.randomUUID(), messages });
    const order = written("user", `2 ryzy papieru A3, ${OWNER}, tel. 600 100 200, Anna Zielny, ul. Lipowa 12/3, 15-001 Białystok`);
    const denied = await ask(FROM_OWNER, [order]);
    expect(denied).toMatchObject({ type: "denied", reason: expect.stringContaining(request.id) });
    expect(await ask({ ...FROM_OWNER, secondRequest: true }, [order])).toMatchObject({ type: "denied" });
    const told = written("assistant", `Taka sama prośba, ${request.id}, czeka od 15 grudnia. Czy wysłać drugą?`);
    expect(await ask(FROM_OWNER, [order, told, written("user", "Tak, drugą.")])).toMatchObject({ type: "denied" });
    expect(await ask({ ...FROM_OWNER, secondRequest: true }, [order, told, written("user", "Tak, drugą.")])).toBe("user-approval");
    expect(await deps.orderRequests.list()).toHaveLength(1);
  });

  test("staff decide on the version they saw", async () => {
    const deps = await open();
    const call = toolsOf(deps);
    const { id } = (await call("requestOrder", FROM_OWNER)).request;
    const version = async () => ((await deps.orderRequests.get(id)) as OrderRequest).version ?? 0;
    const seen = await version();
    for (const sku of ["WRI-BP-BLU", "TON-LJ-BLK"]) {
      const before = await version();
      await call("amendOrderRequest", { requestId: id, proof: OWNER, lines: [{ sku, quantity: 1 }] });
      expect(await version()).toBeGreaterThan(before);
    }
    expect(await deps.orderRequests.decide(id, "accepted", NOW, seen)).toEqual({ ok: false, reason: "changed" });
    expect((await deps.orderRequests.get(id))?.status).toBe("open");
    expect(await deps.orderRequests.decide(id, "accepted", NOW, await version())).toMatchObject({ ok: true, request: { status: "accepted" } });
    expect(await deps.orderRequests.decide(id, "rejected", NOW, seen)).toEqual({ ok: false, reason: "already_decided" });
  });
});

test("in the chat: the answer says that the same request is open, and after a yes the card for a second one comes", async () => {
  const deps = createDeps();
  const { request } = await toolsOf(deps)("requestOrder", FROM_OWNER);
  const model = scriptedModel([
    callsTool("checkAvailability", { product: "PAP-A3-080", quantity: 2 }),
    callsTool("requestOrder", FROM_OWNER),
    says("Taka sama prośba już u nas czeka. Czy wysłać drugą?"),
    callsTool("requestOrder", { ...FROM_OWNER, secondRequest: true }),
  ]);
  let chat: AgentMessage[] = [];
  const post = await openChatApp({ deps, model, today: NOW, onConversation: ({ messages }) => (chat = messages) });
  const writes = (id: string, text: string) => ({ id, role: "user", parts: [{ type: "text", text }] });
  const first = await (await post({ id: "chat-1", messages: [writes("m1", `2 ryzy papieru A3, ${OWNER}, tel. 600 100 200, Anna Zielny, ul. Lipowa 12/3, 15-001 Białystok`)] })).text();
  expect(first).toContain("Czy wysłać drugą?");
  expect(JSON.stringify(chat)).toContain(request.id);
  await (await post({ id: "chat-1", messages: [...chat, writes("m2", "Tak, proszę wysłać drugą.")] })).text();
  const card = chat.at(-1)?.parts.find((part) => part.type === "tool-requestOrder" && part.state === "approval-requested");
  expect(card).toMatchObject({ input: { secondRequest: true } });
  expect(card).not.toHaveProperty("approval.isAutomatic", true);
  expect(await deps.orderRequests.list()).toHaveLength(1);
});
