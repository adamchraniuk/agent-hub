import { expect, spyOn, test } from "bun:test";
import { generateText, streamText } from "ai";
import { MockLanguageModelV4 } from "ai/test";
import { createPlaces, limitsFrom, PlaceRefused } from "./places";

const open = (over: object = {}) => createPlaces(crypto.randomUUID(), { calls: 2, people: 2, perPerson: 1, ...over });
const reason = (error: unknown) => (error instanceof PlaceRefused ? error.reason : (error as Error).name);
const usage = { inputTokens: { total: 1, noCache: 1, cacheRead: undefined, cacheWrite: undefined }, outputTokens: { total: 1, text: 1, reasoning: undefined } };

test("only so many calls run at once, and a failed one frees its place", async () => {
  const places = open();
  let now = 0;
  let most = 0;
  const call = places.gated(async ({ name }: { name: string; signal?: AbortSignal }) => {
    most = Math.max(most, ++now);
    await Bun.sleep(3);
    now--;
    if (name === "bad") throw new Error("x");
    return name;
  });
  const done = await Promise.allSettled(["a", "bad", "b", "c"].map((name) => call({ name })));
  expect([most, ...done.map((r) => r.status)]).toEqual([2, "fulfilled", "rejected", "fulfilled", "fulfilled"]);
});

test("whoever gives up while waiting, or waits too long, never starts, and the next one moves up", async () => {
  const places = open({ calls: 1 });
  const held = Promise.withResolvers<void>();
  const seen: string[] = [];
  const ask = (name: string, options?: { signal?: AbortSignal; waitMs?: number }) => places.run(async () => { seen.push(name); await held.promise; }, options);
  const left = new AbortController();
  const first = ask("first");
  const refused = [ask("left", { signal: left.signal }), ask("late", { waitMs: 5 })].map((p) => p.catch(reason));
  const next = ask("next");
  left.abort();
  expect(await Promise.all(refused)).toEqual(["AbortError", "full"]);
  held.resolve();
  await Promise.all([first, next]);
  expect(seen).toEqual(["first", "next"]);
});

test("a call inside a call takes no second place, so work cannot wait for itself", async () => {
  const places = open({ calls: 1 });
  expect(await places.run(() => places.run(async () => "inner"))).toBe("inner");
});

test("people are counted apart from calls, and a place given back twice counts once", async () => {
  const places = open({ perPerson: 2 });
  const leave = places.enter("a");
  places.enter("a");
  expect(() => places.enter("a")).toThrow(PlaceRefused);
  await places.forPerson("b", async () => expect(await places.forPerson("c", async () => {}).catch(reason)).toBe("full"));
  leave();
  leave();
  places.enter("a");
  expect(await places.forPerson("a", async () => {}).catch(reason)).toBe("person");
});

test("a reloaded module goes on counting", async () => {
  const name = crypto.randomUUID();
  const limits = { calls: 1, people: 1, perPerson: 1 };
  createPlaces(name, limits).enter("a");
  expect(() => createPlaces(name, limits).enter("a")).toThrow(PlaceRefused);
});

test("a streaming model holds its place until it has finished, and gives it back when the reader leaves", async () => {
  const places = open({ calls: 1 });
  const started: ReadableStreamDefaultController[] = [];
  const model = places.model(new MockLanguageModelV4({ doStream: async () => ({ stream: new ReadableStream({ start(out) { started.push(out); out.enqueue({ type: "stream-start", warnings: [] }); } }) }) }));
  const left = new AbortController();
  const first = streamText({ model, prompt: "x", abortSignal: left.signal, onError: () => {} });
  void first.consumeStream();
  await Bun.sleep(5);
  const second = streamText({ model, prompt: "x" });
  const text = second.text;
  await Bun.sleep(5);
  expect(started).toHaveLength(1);
  left.abort();
  await Bun.sleep(5);
  expect(started).toHaveLength(2);
  let third = false;
  const after = places.run(async () => { third = true; });
  for (const part of [{ type: "text-start", id: "t" }, { type: "text-delta", id: "t", delta: "ok" }, { type: "text-end", id: "t" }]) started[1]!.enqueue(part);
  await Bun.sleep(5);
  expect(third).toBe(false);
  // The stream stays open after its last part: a wrapper that asks again at that moment must not wait for itself.
  started[1]!.enqueue({ type: "finish", finishReason: { unified: "stop", raw: undefined }, usage });
  await after;
  started[1]!.close();
  expect(await text).toBe("ok");
});

test("a model that fails gives its place back", async () => {
  const places = open({ calls: 1 });
  const fail = async () => { throw new Error("x"); };
  const model = places.model(new MockLanguageModelV4({ doGenerate: fail, doStream: fail }));
  await expect(generateText({ model, prompt: "x", maxRetries: 0 })).rejects.toThrow();
  await streamText({ model, prompt: "x", maxRetries: 0, onError: () => {} }).consumeStream();
  expect(await places.run(async () => "free")).toBe("free");
});

test("a setting replaces a default, and a wrong one is named and left out", () => {
  const warn = spyOn(console, "warn").mockImplementation(() => {});
  const defaults = { calls: 2, people: 10, perPerson: 1 };
  expect(limitsFrom({ MAX_MODEL_CALLS: "5", MAX_PEOPLE: "", MAX_PER_PERSON: "0" }, defaults)).toEqual({ calls: 5, people: 10, perPerson: 1 });
  expect(warn.mock.calls.flat().join()).toContain("MAX_PER_PERSON");
  warn.mockRestore();
});
