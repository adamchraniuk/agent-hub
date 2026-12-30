import { expect, test } from "bun:test";
import { createUIMessageStream, generateText } from "ai";
import { MockLanguageModelV4 } from "ai/test";
import { openDatabase } from "database";
import { testDatabase } from "database/testing";
import { openUsageDatabase, tracked, useUsageDatabase } from "model-usage";
import { z } from "zod";
import { PUT } from "@/app/api/project/route";
import { OLA, signedInAs, signedOut } from "@/testing/people";
import { emptyStore } from "@/testing/store";
import { LineFull } from "../sources/line";
import { readBody, respond, shownError } from "./respond";

test("a person never reads where the database is or what it said", async () => {
  const away = openDatabase({ schema: "parcel", migrations: [], url: "postgres://agent_hub:secret@127.0.0.1:1/agent_hub" });
  const shown = shownError(await away.all("SELECT 1").catch((error: unknown) => error));
  expect(shown).toMatch(/Spróbuj ponownie|Try again/);
  expect(shown).not.toMatch(/127\.0\.0\.1|ECONN|secret/);
});

const JSON_TYPE = { "Content-Type": "application/json" };

test("a body that is too long is refused before all of it is read", async () => {
  let sent = 0;
  const endless = new ReadableStream<Uint8Array>({ pull(to) { sent++; to.enqueue(new Uint8Array(10_000).fill(32)); } });
  await expect(readBody(new Request("http://localhost/x", { method: "POST", body: endless, headers: JSON_TYPE }), z.unknown())).rejects.toThrow("za długie");
  expect(sent).toBeLessThan(10);
  expect(await readBody(new Request("http://localhost/x", { method: "POST", body: '{"a":"ż"}', headers: JSON_TYPE }), z.object({ a: z.string() }))).toEqual({ a: "ż" });
});

test("a project has more room, but not without end", async () => {
  const holder = globalThis as { parcelStore?: unknown };
  signedInAs(OLA);
  holder.parcelStore = await emptyStore();
  try {
    const put = async (patch: object, padding: number) => (await PUT(new Request("http://localhost/x", { method: "PUT", headers: JSON_TYPE, body: JSON.stringify({ id: "206101_1.0013.366/46", patch }) + " ".repeat(padding) }))).status;
    expect([await put({ skillReason: "x" }, 1_000_000), await put({ skillReason: "x" }, 4_000_000)]).toEqual([200, 400]);
  } finally {
    delete holder.parcelStore;
    signedOut();
  }
});

test("a full line for drawings asks to try again and is not a failure of a service", async () => {
  signedInAs(OLA);
  try {
    const answer = await respond(new Request("http://localhost/x"), "guest", () => { throw new LineFull("za dużo osób"); });
    expect([answer.status, await answer.json()]).toEqual([429, { error: "za dużo osób" }]);
  } finally { signedOut(); }
});

test("a model call belongs to the person, and to a task only when the hub asks", async () => {
  const db = openUsageDatabase(await testDatabase());
  useUsageDatabase(db);
  const model = tracked(new MockLanguageModelV4({ doGenerate: async () => ({ content: [], finishReason: { unified: "stop", raw: "stop" }, usage: { inputTokens: { total: 1, noCache: 1, cacheRead: 0, cacheWrite: 0 }, outputTokens: { total: 1, text: 1, reasoning: undefined } }, warnings: [] }) }), { app: "parcel", model: "anthropic:x" });
  try {
    for (const who of [OLA, { ...OLA, viaHub: true }]) {
      signedInAs(who);
      const answer = await respond(new Request("http://localhost/x", { headers: { "x-hub-run": "r1" } }), "guest", async () => new Response(createUIMessageStream({
        execute: async () => { await Bun.sleep(5); await generateText({ model, prompt: "x" }); },
      }).pipeThrough(new TransformStream({ transform: (chunk, to) => to.enqueue(new TextEncoder().encode(JSON.stringify(chunk))) }))));
      await answer.text();
    }
    const rows = () => db.all<object>("SELECT person, run_id, source FROM calls ORDER BY at");
    for (let i = 0; i < 100 && (await rows()).length < 2; i++) await Bun.sleep(10);
    expect(await rows()).toEqual([{ person: "ola", run_id: null, source: "page" }, { person: "ola", run_id: "r1", source: "web" }]);
  } finally {
    signedOut();
    useUsageDatabase(undefined);
    await db.close();
  }
});
