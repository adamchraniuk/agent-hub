import { afterEach, expect, test } from "bun:test";
import { createPlaces } from "agent-models/places";
import type { LanguageModel } from "ai";
import { MockLanguageModelV4 } from "ai/test";
import { createApp } from "./app.ts";
import { loadRules } from "./harness/prompt.ts";

const rules = loadRules();
const EXTENSION_ID = "abcdefghijklmnopabcdefghijklmnop";
const usage = { inputTokens: { total: 1, noCache: 1, cacheRead: undefined, cacheWrite: undefined }, outputTokens: { total: 1, text: 1, reasoning: undefined } };
const stops: (() => unknown)[] = [];
afterEach(() => Promise.all(stops.splice(0).map((stop) => stop())));

/** A real server, because only there somebody can leave. The model answers after `open`, and stops when it is told to. */
function start(limits: { calls: number; people: number; perPerson: number }, waitMs?: number) {
  const held = Promise.withResolvers<void>();
  const seen = { running: 0, most: 0, started: 0, stopped: 0 };
  const model: LanguageModel = new MockLanguageModelV4({
    doGenerate: async ({ prompt, abortSignal }) => {
      seen.started++;
      seen.most = Math.max(seen.most, ++seen.running);
      const gone = Promise.withResolvers<never>();
      abortSignal?.addEventListener("abort", () => { seen.stopped++; gone.reject(abortSignal.reason); });
      try {
        await Promise.race([held.promise, gone.promise]);
      } finally {
        seen.running--;
      }
      const answer = JSON.stringify(prompt).includes("chat with a tool") ? { action: "translate", target: null, instruction: "", previous: false, language: "en" } : { sourceLanguage: "pl", translation: "Yes", notes: "" };
      return { content: [{ type: "text", text: JSON.stringify(answer) }], finishReason: { unified: "stop", raw: undefined }, usage, warnings: [] };
    },
  });
  const app = createApp({
    auth: { origin: "", require: async (headers) => ({ id: headers.get("x-person")!, role: "user", name: "", guests: [], viaHub: false }) },
    model: { ok: true, model, spec: "x" }, rules, extensionId: EXTENSION_ID, log: () => {}, places: createPlaces(crypto.randomUUID(), limits), waitMs,
  });
  const server = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch: app });
  stops.push(() => { held.resolve(); return server.stop(true); });
  const post = (path: string, person: string, origin: object, body: object, signal?: AbortSignal) => fetch(new URL(path, server.url), { method: "POST", signal, headers: { "Content-Type": "application/json", "Accept-Language": "en", "x-person": person, ...origin }, body: JSON.stringify(body) });
  const translate = async (person: string, signal?: AbortSignal) => {
    const response = await post("/api/translate", person, { Origin: `chrome-extension://${EXTENSION_ID}` }, { text: "Tak" }, signal);
    return [response.status, ((await response.json()) as { error?: string }).error];
  };
  const chat = async (person: string) => (await post("/api/agent/chat", person, {}, { text: "Tak", last: null })).text();
  return { seen, open: held.resolve, translate, chat };
}
const soon = () => Bun.sleep(30);
const BUSY = "The agent is already working on several of your texts. Wait until one is done.";
const FULL = "Many people are using the agent now. Try again in a moment.";

test("two fields one after another both get a translation, and the model gets no more calls at once than set", async () => {
  const { seen, open, translate } = start({ calls: 2, people: 5, perPerson: 3 });
  const answers = [translate("a"), translate("a"), translate("b"), translate("c")];
  await soon();
  expect(seen.started).toBe(2);
  open();
  expect(await Promise.all(answers)).toEqual(Array(4).fill([200, undefined]));
  expect(seen.most).toBe(2);
});

test("too much work of one person, too many people and a long wait are refused in words", async () => {
  const { open, translate, chat } = start({ calls: 1, people: 2, perPerson: 1 }, 100);
  const first = translate("a");
  await soon();
  expect(await translate("a")).toEqual([429, BUSY]);
  expect(await chat("a")).toContain(BUSY);
  const waiting = translate("b");
  await soon();
  expect(await translate("c")).toEqual([429, FULL]);
  expect(await waiting).toEqual([429, FULL]);
  open();
  expect(await first).toEqual([200, undefined]);
});

test("whoever leaves stops the model and gives the place back", async () => {
  const { seen, open, translate } = start({ calls: 1, people: 1, perPerson: 1 });
  const left = new AbortController();
  const gone = translate("a", left.signal).catch(() => "left");
  await soon();
  left.abort();
  expect(await gone).toBe("left");
  await soon();
  expect(seen).toMatchObject({ started: 1, stopped: 1 });
  const next = translate("b");
  await soon();
  open();
  expect(await next).toEqual([200, undefined]);
});

test("a chat turn holds one place from the first call to the last, and its time starts after the wait", async () => {
  const { seen, open, chat, translate } = start({ calls: 1, people: 5, perPerson: 1 });
  const turn = chat("a");
  await soon();
  const other = translate("b");
  open();
  expect(await turn).toContain('"result":"Yes"');
  expect(await other).toEqual([200, undefined]);
  expect([seen.started, seen.most]).toEqual([3, 1]);
});
