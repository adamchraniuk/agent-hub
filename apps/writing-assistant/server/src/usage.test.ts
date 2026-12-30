import { expect, test } from "bun:test";
import { testDatabase } from "database/testing";
import { openUsageDatabase, tracked, useUsageDatabase } from "model-usage";
import { createApp } from "./app.ts";
import { loadRules } from "./harness/prompt.ts";
import { jsonModel } from "./harness/testModel.ts";

const EXTENSION_ID = "abcdefghijklmnopabcdefghijklmnop";

test("calls for the extension and for the hub's chat are saved apart, with the person and the hub's task", async () => {
  const db = openUsageDatabase(await testDatabase());
  useUsageDatabase(db);
  try {
    const ask = async (path: string, viaHub: boolean, answer: unknown, body: object, headers: Record<string, string> = {}) => {
      const app = createApp({
        auth: { origin: "", require: async () => ({ id: "ola", role: "user", name: "", guests: [], viaHub }) },
        model: { ok: true, model: tracked(jsonModel(answer).model, { app: "writing", model: "anthropic:x" }), spec: "x" }, rules: loadRules(), extensionId: EXTENSION_ID, log: () => {},
      });
      await (await app(new Request(`http://127.0.0.1:3010${path}`, { method: "POST", headers: { host: "127.0.0.1:3010", "Content-Type": "application/json", "x-hub-run": "r1", ...headers }, body: JSON.stringify(body) }))).text();
    };
    await ask("/api/translate", false, { sourceLanguage: "pl", translation: "Yes", notes: "" }, { text: "Tak" }, { Origin: `chrome-extension://${EXTENSION_ID}` });
    await ask("/api/agent/chat", true, { action: "other", target: null, instruction: "", previous: false, language: "pl" }, { text: "Napisz wiersz", last: null });
    const rows = () => db.all<object>("SELECT app, purpose, person, run_id, source FROM calls ORDER BY at");
    for (let tries = 0; tries < 200 && (await rows()).length < 2; tries++) await Bun.sleep(10);
    expect(await rows()).toEqual([
      { app: "writing", purpose: "translate", person: "ola", run_id: null, source: "extension" },
      { app: "writing", purpose: "command", person: "ola", run_id: "r1", source: "web" },
    ]);
  } finally {
    useUsageDatabase(undefined);
    await db.close();
  }
});
