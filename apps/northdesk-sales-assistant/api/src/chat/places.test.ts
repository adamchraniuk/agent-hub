import { afterEach, expect, test } from "bun:test";
import { MockLanguageModelV4 } from "ai/test";
import type { Identity } from "auth-client";
import { modelCartridgeHint } from "../agent/agent.ts";
import { AUTH, CHAT_MODEL } from "../core/tokens.ts";
import { LIMITS, places } from "../core/places.ts";
import { chat, rule } from "../quality/fixtures.ts";
import { buildRuleQuestion } from "../quality/judgePrompt.ts";
import { jsonModel } from "../quality/mockModel.ts";
import { createModelRuleJudge } from "../quality/ruleJudge.ts";
import { callsTool, type Chunks, says } from "../scenarios/scriptedModel.ts";
import { openApp, scripted } from "../testing/app.ts";

const soon = () => Bun.sleep(40);
const until = async (done: () => boolean) => {
  for (const end = Date.now() + 10_000; !done() && Date.now() < end; ) await Bun.sleep(5);
};

// The places belong to the whole process, so a test that fails would keep them from the next ones.
const opened: (() => void)[] = [];
afterEach(() => { for (const open of opened.splice(0)) open(); });

/** Answers after `open`. */
async function openHeldChat(loginMs = 0) {
  const held = Promise.withResolvers<void>();
  opened.push(held.resolve);
  const seen = { started: 0, running: 0, most: 0 };
  const model = new MockLanguageModelV4({
    doStream: async ({ abortSignal, toolChoice }) => {
      const answer = toolChoice?.type === "required" ? callsTool("noLookup", { reason: "already_looked_up" }) : says("Dzień dobry!");
      seen.started++;
      seen.most = Math.max(seen.most, ++seen.running);
      type Part = Chunks[number];
      return {
        stream: new ReadableStream<Part>({
          async start(controller) {
            const gone = Promise.withResolvers<void>();
            abortSignal?.addEventListener("abort", () => gone.reject(abortSignal.reason));
            try {
              await Promise.race([held.promise, gone.promise]);
              for (const part of answer) controller.enqueue(part);
              controller.close();
            } catch (error) {
              controller.error(error);
            } finally {
              seen.running--;
            }
          },
        }),
      };
    },
  });
  const identify = async (headers: Headers): Promise<Identity> => {
    const id = new Headers(headers).get("x-person")!;
    await Bun.sleep(loginMs);
    return { id, role: "user", name: "", guests: [], viaHub: false };
  };
  const { request } = await openApp(new Map<symbol, unknown>([[AUTH, { origin: "http://127.0.0.1:3050", identify }], [CHAT_MODEL, scripted(model)]]));
  const ask = async (person: string, signal?: AbortSignal) => {
    const response = await request("POST", "chat", { id: `chat-${person}`, messages: [{ id: "m1", role: "user", parts: [{ type: "text", text: "Dzień dobry" }] }] }, signal, { "x-person": person });
    return { status: response.status, text: await response.text() };
  };
  return { seen, open: held.resolve, ask };
}

test("customers above the limit wait for the model and all get an answer", async () => {
  const { seen, open, ask } = await openHeldChat();
  const answers = Array.from({ length: LIMITS.calls + 2 }, (_, i) => ask(`p${i}`));
  await until(() => seen.started >= LIMITS.calls);
  expect(seen.started).toBe(LIMITS.calls);
  open();
  for (const { status, text } of await Promise.all(answers)) {
    expect(status).toBe(200);
    expect(text).toContain("Dzień dobry!");
    expect(text).not.toContain('"type":"error"');
  }
  expect(seen.most).toBe(LIMITS.calls);
});

test("one person has only so many answers in work, and each finished one makes room", async () => {
  const { seen, open, ask } = await openHeldChat();
  const answers = Array.from({ length: LIMITS.perPerson }, () => ask("ola"));
  await until(() => seen.started === LIMITS.perPerson);
  const refused = await ask("ola");
  expect([refused.status, JSON.parse(refused.text)]).toEqual([429, { error: "Asystent pisze już dla Ciebie odpowiedź. Poczekaj, aż skończy." }]);
  open();
  await Promise.all(answers);
  for (let i = 0; i < LIMITS.perPerson + 2; i++) expect((await ask("ola")).status).toBe(200);
});

test("a customer who leaves gives the place back, also while waiting", async () => {
  const { seen, open, ask } = await openHeldChat();
  const [running, waiting] = [new AbortController(), new AbortController()];
  const gone = Array.from({ length: LIMITS.calls }, (_, i) => ask(`p${i}`, running.signal).catch(() => "left"));
  await until(() => seen.started === LIMITS.calls);
  gone.push(...Array.from({ length: LIMITS.perPerson }, () => ask("waiting", waiting.signal).catch(() => "left")));
  await soon();
  waiting.abort();
  await soon();
  running.abort();
  await Promise.all(gone);
  await until(() => seen.running === 0);
  const again = ask("waiting");
  await until(() => seen.started > LIMITS.calls);
  expect(seen).toMatchObject({ started: LIMITS.calls + 1, running: 1 });
  open();
  expect((await again).status).toBe(200);
});

test("whoever leaves while the session is still checked takes no place", async () => {
  const { seen, open, ask } = await openHeldChat(60);
  for (let i = 0; i < LIMITS.perPerson; i++) await ask("jan", AbortSignal.timeout(20)).catch(() => "left");
  await Bun.sleep(100);
  expect(seen.started).toBe(0);
  open();
  expect((await ask("jan")).status).toBe(200);
});

test("a request that is refused for its content leaves no place taken", async () => {
  const { open, ask } = await openHeldChat();
  open();
  const { request } = await openApp(new Map<symbol, unknown>([[AUTH, { origin: "http://127.0.0.1:3050", identify: async () => ({ id: "ewa", role: "user", name: "", guests: [], viaHub: false }) }]]));
  for (let i = 0; i < LIMITS.perPerson + 1; i++) {
    const response = await request("POST", "chat", { messages: [{ id: "m1", role: "user", parts: [{ type: "text", text: "Dzień dobry" }] }] });
    expect(response.status).toBe(503);
    await response.text();
  }
  expect((await ask("ewa")).status).toBe(200);
});

test("the judge and the cartridge hint wait too, and their time starts after the wait", async () => {
  const held = Promise.withResolvers<void>();
  opened.push(held.resolve);
  const busy = Array.from({ length: LIMITS.calls }, () => places.run(() => held.promise));
  const verdict = jsonModel({ reasoning: "x", supporting_turns: [], verdict: "kept", verdict_probability: 0.9 });
  const codes = jsonModel({ codes: ["TN-2420"] });
  const judged = createModelRuleJudge({ model: verdict.model, modelId: "m", timeoutMs: 30 }).judge(buildRuleQuestion(rule("GR-001"), chat("SC-P01")));
  const hinted = modelCartridgeHint(codes.model, { timeoutMs: 30, log: () => {} })("Brother", "toner");
  await Bun.sleep(60);
  expect([verdict.prompts.length, codes.prompts.length]).toEqual([0, 0]);
  held.resolve();
  await Promise.all(busy);
  expect(await judged).toMatchObject({ option: "kept" });
  expect(await hinted).toEqual({ codes: ["TN-2420"] });
});
