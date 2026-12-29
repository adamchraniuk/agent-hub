import { expect, spyOn, test } from "bun:test";
import { convertArrayToReadableStream, MockLanguageModelV4 } from "ai/test";
import { createDeps } from "../agent/fixtures.ts";
import { scriptedModel, says } from "../scenarios/scriptedModel.ts";
import { postChat, openChatApp } from "../testing/app.ts";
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
