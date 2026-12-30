import { afterAll, beforeEach, expect, spyOn, test } from "bun:test";
import { claudeCodeModel, modelCall, resolveImageModel, takesSeveralPictures } from "agent-models";
import { APICallError, generateImage, generateText, streamText } from "ai";
import { MockImageModelV4, MockLanguageModelV4, simulateReadableStream } from "ai/test";
import { type Database, openDatabase } from "database";
import { testDatabase } from "database/testing";
import { z } from "zod";
import { asUsage, fromRequest, type Work } from "./context";
import { priceOf } from "./prices";
import { shared } from "./shared";
import { openUsageDatabase, reprice, usageOfRun, usageReport, useUsageDatabase, writeCall } from "./store";
import { tracked, trackedImage } from "./tracked";

const db: Database = openUsageDatabase(await testDatabase());
beforeEach(async () => {
  await db.run("TRUNCATE calls");
  useUsageDatabase(db);
});
afterAll(async () => { useUsageDatabase(undefined); await db.close(); });

type Row = Record<string, unknown>;
const rows = async () => {
  await Promise.all(shared().writing);
  return db.all<Row>("SELECT * FROM calls ORDER BY at, id");
};
const usage = { inputTokens: { total: 1000, noCache: 600, cacheRead: 300, cacheWrite: 100 }, outputTokens: { total: 50, text: 50, reasoning: undefined } };
const generated = (rest: object = {}) => ({ content: [{ type: "text" as const, text: "{}" }], finishReason: { unified: "stop" as const, raw: "stop" }, usage, warnings: [], ...rest });
const model = (doGenerate: any, spec = "anthropic:claude-opus-5-6") =>
  tracked(new MockLanguageModelV4({ modelId: spec.split(":")[1], doGenerate }), { app: "parcel", model: spec, purpose: "layout" });
const refusal = (statusCode: number, isRetryable = false) => new APICallError({ message: "no", url: "x", requestBodyValues: {}, statusCode, isRetryable });

test("one call leaves one row, with the cache apart, its cost, and for whom it was", async () => {
  await asUsage({ person: "ola", run: "r1", source: "web" }, () => generateText({ model: model(async () => generated()), prompt: "Tajne" }));
  const [row, ...others] = await rows();
  expect(others).toEqual([]);
  expect(row).toMatchObject({ app: "parcel", purpose: "layout", model: "anthropic:claude-opus-5-6", model_id: "claude-opus-5-6", billing: "api", input: 600, cache_read: 300, cache_write: 100, output: 50, outcome: "ok", cost_from: "prices", run_id: "r1", person: "ola", source: "web" });
  expect(row!.cost_usd).toBeCloseTo((600 * 4 + 300 * 0.2 + 100 * 5 + 50 * 20) / 1e6, 12);
  expect(JSON.stringify(row)).not.toContain("Tajne");
});

test("a repeated try is a call of its own, and a bad answer still counts its tokens", async () => {
  let tries = 0;
  await generateText({ model: model(async () => { if (!tries++) throw refusal(529, true); return generated(); }), prompt: "x" });
  expect((await rows()).map((r) => [r.outcome, r.output])).toEqual([["failed", 0], ["ok", 50]]);
  await expect(modelCall(model(async () => generated()))({ system: "", prompt: "x", schema: z.object({ area: z.number() }) })).rejects.toThrow();
  expect((await rows()).at(-1)).toMatchObject({ outcome: "ok", output: 50 });
});

test("a call that was refused, stopped or out of time leaves a row without tokens or cost", async () => {
  const hangs = async ({ abortSignal }: { abortSignal?: AbortSignal }) => new Promise<never>((_, refuse) => abortSignal!.addEventListener("abort", () => refuse(abortSignal!.reason)));
  await generateText({ model: model(async () => { throw refusal(429); }), prompt: "x", maxRetries: 0 }).catch(() => {});
  const stop = new AbortController();
  setTimeout(() => stop.abort(), 10);
  await generateText({ model: model(hangs), prompt: "x", abortSignal: stop.signal }).catch(() => {});
  await generateText({ model: model(hangs), prompt: "x", abortSignal: AbortSignal.any([new AbortController().signal, AbortSignal.timeout(10)]) }).catch(() => {});
  expect((await rows()).map((r) => [r.outcome, r.input, r.cost_usd])).toEqual([["limit", 0, null], ["aborted", 0, null], ["timeout", 0, null]]);
});

test("a stream is saved when it finishes, and as stopped when it does not", async () => {
  const chunks = [{ type: "stream-start", warnings: [] }, { type: "response-metadata", modelId: "claude-haiku-5-5-20261001" }, { type: "text-start", id: "1" }, { type: "text-delta", id: "1", delta: "a" }, { type: "text-end", id: "1" }, { type: "finish", finishReason: { unified: "stop", raw: "stop" }, usage }];
  const streams = (delay: number | null) => tracked(new MockLanguageModelV4({ modelId: "claude-haiku-5-5", doStream: async () => ({ stream: simulateReadableStream({ chunks: chunks as never[], chunkDelayInMs: delay }) }) }), { app: "pc-builder", model: "anthropic:claude-haiku-5-5" });
  await streamText({ model: streams(null), prompt: "x" }).consumeStream();
  const stop = new AbortController();
  setTimeout(() => stop.abort(), 30);
  await streamText({ model: streams(20), prompt: "x", abortSignal: stop.signal, onError() {} }).consumeStream();
  const all = await rows();
  expect(all.map((r) => [r.outcome, r.output])).toEqual([["ok", 50], ["aborted", 0]]);
  expect(all[0]!.cost_usd).toBeCloseTo((600 * 0.1 + 300 * 0.01 + 100 * 0.125 + 50 * 0.5) / 1e6, 12);
});

test("Claude Code gives its own cost and model, and the subscription is kept apart", async () => {
  const out = (over: object) => JSON.stringify({ is_error: false, subtype: "success", result: "ok", usage: { input_tokens: 2, output_tokens: 5, cache_creation_input_tokens: 10, cache_read_input_tokens: 3 }, ...over });
  const ask = (reply: string) => generateText({ model: tracked(claudeCodeModel("opus", { run: async () => reply }), { app: "hub", model: "claude-code:opus" }), prompt: "x" }).catch(() => {});
  await ask(out({ total_cost_usd: 0.25, modelUsage: { "claude-haiku-5-5": { outputTokens: 1 }, "claude-opus-5-6[1m]": { outputTokens: 4, canonicalModel: "claude-opus-5-6" } } }));
  await Bun.sleep(5);
  await ask(out({ total_cost_usd: "changed", modelUsage: 7 }));
  await Bun.sleep(5);
  await ask(out({ is_error: true, result: "You've hit your limit" }));
  expect((await rows()).map((r) => [r.outcome, r.model_id, r.billing, r.cost_usd, r.cost_from, r.input, r.cache_write])).toEqual([
    ["ok", "claude-opus-5-6", "subscription", 0.25, "claude-code", 2, 10], ["ok", "opus", "subscription", null, null, 2, 10], ["limit", "opus", "subscription", null, null, 0, 0],
  ]);
});

test("a picture is saved without a cost", async () => {
  const picture = new MockImageModelV4({ doGenerate: async () => ({ images: [new Uint8Array([0xff, 0xd8, 0xff])], warnings: [], response: { timestamp: new Date(), modelId: "m", headers: {} } }) });
  await generateImage({ model: trackedImage(picture, { app: "parcel", model: "google:claude-opus-5-6", purpose: "picture" }), prompt: "x" });
  expect(await rows()).toMatchObject([{ purpose: "picture", outcome: "ok", cost_usd: null }]);
});

test("a price depends on the day and on the length of the whole input", () => {
  const million = { input: 1e6, cacheRead: 0, cacheWrite: 0, output: 0 };
  expect(["2026-12-31T23:59:59Z", "2027-01-01T00:00:00Z"].map((at) => priceOf("gemini-3.8-flash", million, new Date(at)))).toEqual([0.75, 1.5]);
  const haiku = (cacheRead: number) => priceOf("claude-haiku-5-5", { input: 50_000, cacheRead, cacheWrite: 0, output: 0 }, new Date());
  expect(haiku(50_000)).toBeCloseTo(0.0055, 10);
  expect(haiku(50_001)).toBeCloseTo(0.0275, 6);
  for (const unknown of ["nobody-knows", "constructor"]) expect(priceOf(unknown, million, new Date())).toBeNull();
});

test("repricing fills in only what was not known", async () => {
  const add = (rest: object) => writeCall({ at: new Date("2026-12-31T12:00:00Z"), app: "hub", purpose: null, model: "google:gemini-3.8-flash", modelId: "gemini-3.8-flash", billing: "api", input: 1e6, cacheRead: 0, cacheWrite: 0, output: 0, ms: 1, outcome: "ok", costUsd: null, costFrom: null, run: null, person: null, source: "web", ...rest });
  add({ purpose: "empty" });
  add({ purpose: "known", costUsd: 9, costFrom: "prices" });
  add({ purpose: "subscription", billing: "subscription" });
  add({ purpose: "stopped", outcome: "aborted" });
  await rows();
  expect([await reprice(db), await reprice(db)]).toEqual([1, 0]);
  expect(Object.fromEntries((await rows()).map((r) => [r.purpose, r.cost_usd]))).toEqual({ empty: 0.75, known: 9, subscription: null, stopped: null });
});

test("without a database the answer comes all the same, and writing rests for a minute", async () => {
  const log = spyOn(console, "error").mockImplementation(() => {});
  const away = openDatabase({ schema: "usage", migrations: [], url: "postgres://a:secret@127.0.0.1:1/a" });
  const tries = spyOn(away, "run");
  useUsageDatabase(away);
  for (let i = 0; i < 2; i++) {
    expect((await generateText({ model: model(async () => generated()), prompt: "x" })).text).toBe("{}");
    await Promise.all(shared().writing);
  }
  expect(tries).toHaveBeenCalledTimes(1);
  expect(JSON.stringify(log.mock.calls)).not.toContain("secret");
  log.mockRestore();
});

test("a test without a database of its own writes nothing", async () => {
  useUsageDatabase(undefined);
  await generateText({ model: model(async () => generated()), prompt: "x" });
  expect(shared().db).toBeUndefined();
});

test("the sums keep tests of models out until asked, and the two kinds of cost apart", async () => {
  const say = (work: Work, spec: string) => asUsage(work, () => generateText({ model: model(async () => generated(), spec), prompt: "x" }));
  await say({ person: "ola", source: "web", run: "r1" }, "anthropic:claude-opus-5-6");
  await say({ person: "jan", source: "page" }, "openai:unknown");
  await say({ source: "eval" }, "anthropic:claude-opus-5-6");
  await rows();
  const from = new Date(Date.now() - 60_000).toISOString();
  const report = await usageReport({ from, zone: "Asia/Tokyo" });
  expect(report.total).toMatchObject({ calls: 2, input: 1200, cacheRead: 600, cacheWrite: 200, output: 100, subscriptionUsd: 0, unpriced: 1 });
  expect(report.total.apiUsd).toBeCloseTo(0.00396, 10);
  expect(report.evalCalls).toBe(1);
  expect(report.by.person.map((p) => p.key)).toEqual(["jan", "ola"]);
  expect(report.by.purpose).toMatchObject([{ key: "parcel:layout", calls: 2 }]);
  expect(report.by.day.map((d) => d.calls)).toEqual([2]);
  expect((await usageReport({ from, zone: "UTC", evals: true })).by.source.map((s) => s.key)).toEqual(["eval", "page", "web"]);
  expect((await usageReport({ from: new Date(Date.now() + 60_000).toISOString(), zone: "UTC" })).total).toMatchObject({ calls: 0, input: 0, apiUsd: 0 });
  expect(await usageOfRun("r1")).toMatchObject([{ app: "parcel", key: "anthropic:claude-opus-5-6", calls: 1 }]);
});

test("only the hub may say which task a call belongs to", () => {
  const headers = (run: string) => new Headers({ "x-hub-run": run });
  expect(fromRequest({ id: "ola", viaHub: true }, headers("r-1_a"))).toEqual({ person: "ola", source: "web", run: "r-1_a" });
  expect(fromRequest({ id: "ola", viaHub: true }, headers("a b"))).toEqual({ person: "ola", source: "web" });
  expect(fromRequest({ id: "ola", viaHub: false }, headers("r1"))).toEqual({ person: "ola", source: "page" });
});

test("a tracked image model still says whether it takes several pictures", async () => {
  const takes = (spec: string) => takesSeveralPictures(trackedImage(resolveImageModel(spec, { env: { GOOGLE_GENERATIVE_AI_API_KEY: "x", OPENAI_API_KEY: "x" } }), { app: "parcel", model: spec }));
  expect(await Promise.all(["google:gemini-3-pro-image-preview", "openai:gpt-image-2", "openai:dall-e-2"].map(takes))).toEqual([true, true, false]);
});
