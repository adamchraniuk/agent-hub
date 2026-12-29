import { expect, test } from "bun:test";
import { convertArrayToReadableStream, MockLanguageModelV4 } from "ai/test";
import { createDeps } from "../agent/fixtures.ts";
import { postChat, openChatApp } from "../testing/app.ts";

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
