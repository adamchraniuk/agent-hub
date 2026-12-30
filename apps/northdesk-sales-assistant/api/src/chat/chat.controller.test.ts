import { describe, expect, spyOn, test } from "bun:test";
import { convertArrayToReadableStream, MockLanguageModelV4 } from "ai/test";
import type { Conversation } from "../../../shared/types.ts";
import type { Identity } from "auth-client";
import { tracked } from "model-usage";
import { createDeps } from "../agent/fixtures.ts";
import { savedCalls } from "../testing/savedCalls.ts";
import { callsTool, scriptedModel, says } from "../scenarios/scriptedModel.ts";
import { AUTH, CHAT_MODEL } from "../core/tokens.ts";
import { stored } from "../core/stored.ts";
import { openQualityStore } from "../quality/databaseStore.ts";
import { createMemoryQualityStore } from "../quality/store.ts";
import { QUALITY_STORE } from "../quality/tokens.ts";
import { sharedDatabase } from "../testing/programs.ts";
import { openApp, postChat, openChatApp, scripted } from "../testing/app.ts";
import { logAndSave } from "./observer.ts";

const question = (text = "Dzień dobry") => ({ id: "chat-1", messages: [{ id: "m1", role: "user", parts: [{ type: "text", text }] }] });
const until = async (done: () => boolean) => {
  for (let tries = 0; !done() && tries < 200; tries += 1) await Bun.sleep(5);
};

/** Says one word and then waits, as a slow model does. */
function pausingModel() {
  const seen: { aborted: boolean; finish: () => void } = { aborted: false, finish: () => {} };
  const model = new MockLanguageModelV4({
    doStream: async ({ abortSignal }) => ({
      stream: new ReadableStream({
        start(controller) {
          controller.enqueue({ type: "stream-start", warnings: [] });
          controller.enqueue({ type: "text-start", id: "t" });
          controller.enqueue({ type: "text-delta", id: "t", delta: "Pierwsze" });
          seen.finish = () => controller.close();
          abortSignal?.addEventListener("abort", () => {
            seen.aborted = true;
            controller.error(abortSignal.reason);
          });
        },
      }),
    }),
  });
  return { model, seen };
}

test("the answer is sent as the model writes it, and a customer who leaves stops the model", async () => {
  const { model, seen } = pausingModel();
  const saved: unknown[] = [];
  const post = await openChatApp({ deps: createDeps(), model, onConversation: (chat) => saved.push(chat) });
  const customer = new AbortController();
  const response = await post(question(), customer.signal);
  expect(response.headers.get("content-type")).toStartWith("text/event-stream");

  const reader = response.body!.getReader();
  let text = "";
  while (!text.includes("Pierwsze")) text += new TextDecoder().decode((await reader.read()).value);
  expect(seen.aborted).toBe(false);

  customer.abort();
  await until(() => seen.aborted);
  expect(seen.aborted).toBe(true);
  expect(saved).toEqual([]);
});

test("a chat far over Express's 100 kB default is accepted", async () => {
  const model = new MockLanguageModelV4({ doStream: async () => ({ stream: convertArrayToReadableStream([]) }) });
  const long = { id: "a1", role: "assistant", parts: [{ type: "text", text: "a".repeat(400_000) }] };
  const { messages } = question();
  const response = await postChat({ messages: [...messages, long, ...messages] }, { deps: createDeps(), model });
  expect(response.status).toBe(200);
  await response.text();
});

test("a history that tool results make too large for the model is refused before the model is called", async () => {
  const model = scriptedModel([says("Dzień dobry!")]);
  const { messages } = question();
  const withResults = (parts: number) => ({
    id: "a1",
    role: "assistant",
    parts: Array.from({ length: parts }, (_, index) => ({
      type: "tool-findProducts",
      toolCallId: `c${index}`,
      state: "output-available",
      input: { query: "papier" },
      output: { matches: [], note: "x".repeat(50_000) },
    })),
  });
  const post = await openChatApp({ deps: createDeps(), model, language: "en" });
  const over = await post({ messages: [...messages, withResults(10), ...messages] });
  expect([over.status, await over.json()]).toEqual([400, { error: expect.stringContaining("Start a new chat") }]);
  expect(model.doStreamCalls).toHaveLength(0);
  const within = await post({ messages: [...messages, withResults(9), ...messages] });
  expect(within.status).toBe(200);
  await within.text();
  expect(model.doStreamCalls).not.toHaveLength(0);
});

test("the answer ends only once the chat is recorded, and a recording that fails does not spoil it", async () => {
  const warn = spyOn(console, "warn").mockImplementation(() => {});
  let recorded = false;
  const saveConversation = async () => {
    await Bun.sleep(50);
    recorded = true;
    throw new Error("the database is away");
  };
  const { onConversation } = logAndSave({ saveConversation } as unknown as Parameters<typeof logAndSave>[0]);
  const response = await postChat(question(), { deps: createDeps(), model: scriptedModel([says("Dzień dobry!")]), onConversation });
  const answer = await response.text();
  expect(recorded).toBe(true);
  expect(answer).toContain("Dzień dobry!");
  expect(answer).not.toContain('"type":"error"');
  expect(warn.mock.calls.flat().join()).toContain("chat not recorded: Error: the database is away");
  warn.mockRestore();
});

test("the log of a tool call keeps what was looked up and nothing that says who asked or where they are", () => {
  const log = spyOn(console, "log").mockImplementation(() => {});
  const { onToolCall } = logAndSave(stored(createMemoryQualityStore()));
  const secret = { recipient: "Anna Zielny", street: "ul. Lipowa 12/3", postalCode: "15-001", city: "Białystok", phone: "600100200" };
  const input = {
    customerId: "CUS-0001",
    newCustomer: { company: "Lipowa Studio", taxId: "5261040828", city: "Kraków", contactName: "Jan Nowak" },
    proof: "jan@example.com",
    delivery: { accountAddress: true, ...secret },
    lines: [{ sku: "PAP-A3-080", quantity: 2, delivery: secret, recipients: ["Ewa Lis"] }],
  };
  onToolCall({ tool: "requestOrder", input, durationMs: 1, ok: true });
  const line = log.mock.calls.flat().join();
  log.mockRestore();
  for (const kept of ["CUS-0001", "PAP-A3-080", '"quantity":2', '"accountAddress":true']) expect(line).toContain(kept);
  for (const gone of [...Object.values(secret), "Lipowa", "5261040828", "Kraków", "Nowak", "jan@", "Ewa Lis"]) expect(line).not.toContain(gone);
});

describe.each([
  ["memory", async () => stored(createMemoryQualityStore())],
  ["Postgres", async () => openQualityStore((await sharedDatabase())(), { rules: [], samples: [] })],
] as const)("whose recorded chat it is, in %s", (_, open) => {
  const as = (id: string, guests: string[] = []): Identity => ({ id, guests, role: "user", name: id, viaHub: false });

  test("nobody writes over another person's chat; a guest who signed in keeps theirs", async () => {
    const warn = spyOn(console, "warn").mockImplementation(() => {});
    const store = await open();
    let who = as("guest-1");
    const { request } = await openApp(new Map<symbol, unknown>([
      [QUALITY_STORE, store],
      [AUTH, { origin: "http://127.0.0.1:3050", identify: async () => who }],
      [CHAT_MODEL, scripted(scriptedModel(Array.from({ length: 4 }, () => says("Dzień dobry!"))))],
    ]));
    const ask = async (person: Identity, text: string) => {
      who = person;
      const response = await request("POST", "chat", question(text));
      expect(await response.text()).toContain("Dzień dobry!");
      const saved = await store.getConversation("CH-chat-1");
      return [saved?.owner, saved?.title];
    };
    expect(await ask(as("guest-1"), "pierwsze")).toEqual(["guest-1", "pierwsze"]);
    expect(await ask(as("anna", ["guest-1"]), "drugie")).toEqual(["anna", "drugie"]);
    expect(await ask(as("ewa"), "obce")).toEqual(["anna", "drugie"]);
    expect(await ask(as("guest-1"), "dawny gość")).toEqual(["anna", "drugie"]);
    expect(warn.mock.calls.flat().join()).toContain("chat not recorded: it belongs to somebody else");
    expect(warn.mock.calls.flat().join()).not.toContain("ewa");
    warn.mockRestore();
  });

  test("a chat recorded before owners were kept is taken over by nobody", async () => {
    const store = await open();
    const old: Conversation = { id: "CH-old", kind: "customer_chat", title: "old", startedAt: "2026-12-01T10:00:00.000Z", source: "chat", turns: [] };
    expect(await store.saveConversation(old)).toEqual(old);
    expect(await store.saveConversation({ ...old, title: "new", owner: "ewa" })).toBeUndefined();
    expect(await store.saveConversation({ ...old, title: "new" })).toBeUndefined();
    expect(await store.getConversation("CH-old")).toEqual(old);
  });

  test("two people who come with one id at once leave one person's chat", async () => {
    const store = await open();
    const chat = (owner: string): Conversation => ({ id: "CH-1", kind: "customer_chat", title: owner, owner, startedAt: "2026-12-01T10:00:00.000Z", source: "chat", turns: [] });
    const saved = await Promise.all(["anna", "ewa"].map((owner) => store.saveConversation(chat(owner))));
    expect(saved.filter(Boolean)).toHaveLength(1);
    expect(await store.getConversation("CH-1")).toEqual(saved.find(Boolean)!);
  });
});

test("each step of an answer is saved for the person, and for a task only when the hub asks", async () => {
  await using saved = await savedCalls();
  const lookup = () => callsTool("noLookup", { reason: "already_looked_up" });
  const model = tracked(scriptedModel([lookup(), says("Dzień dobry."), lookup(), says("Dzień dobry.")]), { app: "northdesk", model: "anthropic:x" });
  for (const viaHub of [true, false]) {
    const who: Identity = { id: "ola", role: "user", name: "Ola", guests: [], viaHub };
    const { request } = await openApp(new Map<symbol, unknown>([[CHAT_MODEL, scripted(model)], [AUTH, { origin: "", identify: async () => who }]]));
    await (await request("POST", "chat", question(), null, { "x-hub-run": "r1" })).text();
  }
  const row = { app: "northdesk", purpose: "answer", person: "ola", outcome: "ok" };
  const web = { ...row, run_id: "r1", source: "web" };
  const page = { ...row, run_id: null, source: "page" };
  expect(await saved("app, purpose, person, outcome, run_id, source", 4)).toEqual([web, web, page, page]);
});
