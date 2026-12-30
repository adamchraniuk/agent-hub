import { expect, test } from "bun:test";
import { createUIMessageStream, createUIMessageStreamResponse, generateText } from "ai";
import { MockLanguageModelV4 } from "ai/test";
import { testDatabase } from "database/testing";
import { openUsageDatabase, tracked, useUsageDatabase } from "model-usage";
import { signedIn, signedOut } from "@/testing/people";
import { respond } from "./respond";

test("a model call belongs to the person, and to a task only when the hub asks", async () => {
  const db = openUsageDatabase(await testDatabase());
  useUsageDatabase(db);
  const model = tracked(new MockLanguageModelV4({ doGenerate: async () => ({ content: [], finishReason: { unified: "stop", raw: "stop" }, usage: { inputTokens: { total: 1, noCache: 1, cacheRead: 0, cacheWrite: 0 }, outputTokens: { total: 1, text: 1, reasoning: undefined } }, warnings: [] }) }), { app: "pc-builder", model: "anthropic:x" });
  try {
    for (const viaHub of [false, true]) {
      signedIn({ viaHub });
      let stream: Response | undefined;
      await respond(new Request("http://localhost/x", { headers: { "x-hub-run": "r1" } }), "agent", async () => {
        stream = createUIMessageStreamResponse({ stream: createUIMessageStream({ execute: async () => { await Bun.sleep(5); await generateText({ model, prompt: "x" }); } }) });
        return {};
      });
      await stream!.text();
    }
    const rows = () => db.all<object>("SELECT person, run_id, source FROM calls ORDER BY at");
    for (let tries = 0; tries < 200 && (await rows()).length < 2; tries++) await Bun.sleep(10);
    expect(await rows()).toEqual([{ person: "ola", run_id: null, source: "page" }, { person: "ola", run_id: "r1", source: "web" }]);
  } finally {
    signedOut();
    useUsageDatabase(undefined);
    await db.close();
  }
});
