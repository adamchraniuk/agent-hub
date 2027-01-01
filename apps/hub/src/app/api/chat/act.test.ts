import { afterAll, afterEach, beforeAll, expect, test } from "bun:test";
import { startTestAuth, type TestAuth } from "auth-client/testing";
import { testDatabase } from "database/testing";
import type { CardAct, RunRecord } from "../../../lib/contract";
import { caseFrom } from "../../../lib/cases";
import { tasks } from "../../../lib/queue/shared";
import { startWorker } from "../../../lib/queue/work";
import { route } from "../../../lib/router";
import { store } from "../../../lib/store/db";
import { startFakeAgents } from "../../../testing/fakeAgents";
import { startRedis } from "../../../testing/redis";
import { POST as again } from "../runs/[id]/again/route";
import { POST as chat } from "./route";

const agents = startFakeAgents();
const NAMES = ["AUTH_URL", "AUTH_SERVICE_KEY", "DATABASE_URL", "REDIS_URL", "ROUTER_MODEL", ...Object.keys(agents.urls)];
const before = { ...process.env };
let login: TestAuth;
let redis: Awaited<ReturnType<typeof startRedis>>;
let worker: Awaited<ReturnType<typeof startWorker>>;
/** What a model of the router was asked. */
const asked: string[] = [];

const forget = () => Object.assign(globalThis, { hubStore: undefined, hubAuth: undefined, hubTasks: undefined });
beforeAll(async () => {
  [login, redis] = await Promise.all([startTestAuth({ serviceKey: "test-key" }), startRedis()]);
  forget();
  Object.assign(process.env, agents.urls, { AUTH_URL: login.url, AUTH_SERVICE_KEY: "test-key", DATABASE_URL: await testDatabase(), REDIS_URL: redis.url, ROUTER_MODEL: "rules" });
  worker = await startWorker(store(), { choose: (messages, context, signal) => route(messages, context, signal, async ({ prompt }) => { asked.push(prompt); throw new Error("no model in tests"); }) });
});
afterEach(() => { agents.reset(); asked.length = 0; Object.assign(process.env, agents.urls); });
afterAll(async () => {
  await worker.close();
  await tasks().close();
  agents.stop();
  await login.stop();
  await redis.stop();
  for (const name of NAMES) if (before[name] === undefined) delete process.env[name]; else process.env[name] = before[name];
  forget();
});

const TAKE: CardAct = { agentId: "pc-builder", data: { take: "budget", budget: 9500, nested: { anything: ["ż", 1, null] } } };
function somebody(id: string) {
  const cookie = login.signIn({ role: "user", id });
  const post = async (answer: typeof again, body: object, runId = "") => {
    const response = await answer(new Request("http://127.0.0.1:3040/api/x", { method: "POST", headers: { host: "127.0.0.1:3040", "Content-Type": "application/json", ...cookie }, body: JSON.stringify(body) }), { params: Promise.resolve({ id: runId }) });
    return { status: response.status, body: (await response.json()) as { runId: string; error?: string } };
  };
  const ended = async ({ status, body }: Awaited<ReturnType<typeof post>>): Promise<RunRecord> => {
    expect([status, body.error]).toEqual([200, undefined]);
    for (let i = 0; i < 400 && ["queued", "running"].includes((await store().run(body.runId))!.status); i++) await Bun.sleep(10);
    return (await store().run(body.runId))!;
  };
  const talk = `${id}-talk`;
  const send = (body: object) => post(chat, { id: talk, ...body });
  return { talk, send, sent: async (body: object) => ended(await send(body)), again: (run: RunRecord, agentId?: string) => post(again, { agentId }, run.id), ended, messages: async () => (await store().messages(talk))! };
}
const chats = () => agents.stats().bodies.filter(({ path }) => path.endsWith("/chat"));

test("an act goes unread to the agent of its card with the last card, asks no router, and the words stay in the conversation", async () => {
  const ola = somebody("ola");
  await ola.sent({ text: "Komputer do gier do 9000 zł", context: { agentId: "pc-builder" } });
  const run = await ola.sent({ text: "Przetłumacz: biorę zestaw za 9500 zł", act: TAKE, context: { agentId: "writing" } });
  expect(run).toMatchObject({ agentId: "pc-builder", status: "ok", request: "Przetłumacz: biorę zestaw za 9500 zł", route: { by: "rule", decision: "stay" } });
  expect(asked).toEqual([]);
  expect(chats().at(-1)).toMatchObject({ path: "/pc/api/agent/chat", body: { text: "Przetłumacz: biorę zestaw za 9500 zł", act: TAKE.data, last: { needs: { use: "gaming" } }, artifact: expect.any(String) } });
  expect((await ola.messages()).at(-2)!.parts).toEqual([{ type: "text", text: "Przetłumacz: biorę zestaw za 9500 zł" }, { type: "data-act", data: TAKE }]);

  await ola.sent({ text: "Zrób to ciszej", context: { agentId: "pc-builder" } });
  expect(chats().at(-1)!.body).not.toHaveProperty("act");
});

test("trying again sends the same act, and only to the agent of the card", async () => {
  const jan = somebody("jan");
  process.env.PC_BUILDER_URL = "http://127.0.0.1:1";
  const failed = await jan.sent({ text: "Biorę zestaw za 9500 zł", act: TAKE });
  expect(failed).toMatchObject({ status: "error", error: expect.stringContaining("nie odpowiada") });
  process.env.PC_BUILDER_URL = agents.urls.PC_BUILDER_URL;
  expect(await jan.again(failed, "writing")).toMatchObject({ status: 409, body: { error: expect.stringContaining("innego agenta") } });
  expect(await jan.ended(await jan.again(failed))).toMatchObject({ status: "ok", agentId: "pc-builder" });
  expect(chats()).toMatchObject([{ path: "/pc/api/agent/chat", body: { text: "Biorę zestaw za 9500 zł", act: TAKE.data } }]);
});

test("an act into somebody else's conversation is refused", async () => {
  const [ewa, obcy] = [somebody("ewa"), somebody("obcy")];
  const run = await ewa.sent({ text: "Komputer do gier do 9000 zł", context: { agentId: "pc-builder" } });
  expect((await obcy.send({ id: ewa.talk, text: "Biorę", act: TAKE })).status).toBe(404);
  expect((await obcy.again(run)).status).toBe(404);
  expect(await ewa.messages()).toHaveLength(2);
  expect(chats()).toHaveLength(1);
});

test("an agent that does not know acts gets nothing, and the person reads why", async () => {
  const run = await somebody("iga").sent({ text: "Przyjmij dwie poprawki", act: { agentId: "invoices", data: { keep: [1, 2] } } });
  expect(run).toMatchObject({ agentId: "invoices", status: "error", error: expect.stringContaining("nie zna tego przycisku") });
  expect(chats()).toEqual([]);
});

test.each([
  ["too large", { text: "Biorę", act: { ...TAKE, data: { x: "x".repeat(4000) } } }],
  ["not an object", { text: "Biorę", act: { ...TAKE, data: [1] } }],
  ["without words", { text: "", act: TAKE }],
  ["of nobody", { text: "Biorę", act: { data: {} } }],
  ["with files", { text: "Biorę", act: TAKE, files: [{ agentId: "pc-builder", id: "1", name: "a.pdf" }] }],
])("an act is refused before it is saved: %s", async (_, body) => {
  const ada = somebody("ada");
  expect((await ada.send(body)).status).toBe(400);
  expect(await store().messages(ada.talk)).toBeNull();
});

test("no case is made from the work of a button", async () => {
  const szef = somebody("szef");
  const run = await szef.sent({ text: "Biorę zestaw za 9500 zł", act: TAKE });
  const messages = await szef.messages();
  expect(() => caseFrom(run, messages)).toThrow("praca przycisku");
});
