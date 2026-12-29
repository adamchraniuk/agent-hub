import { expect, test } from "bun:test";
import type { TalkEvent } from "../contract";
import { talkStream } from "./talkStream";

test("a page that leaves lets go of what its view has opened", async () => {
  let open = 0;
  async function* view(closed: AbortSignal): AsyncGenerator<TalkEvent> {
    open++;
    try {
      yield {} as TalkEvent;
      await new Promise((done) => closed.addEventListener("abort", done));
    } finally {
      open--;
    }
  }
  const page = new AbortController();
  const reader = talkStream(view, page.signal, async () => true).getReader();
  await reader.read();
  expect(open).toBe(1);
  page.abort();
  await Bun.sleep(5);
  expect(open).toBe(0);

  await talkStream(view, AbortSignal.abort(), async () => true).getReader().read();
  await Bun.sleep(5);
  expect(open).toBe(0);
});
