import type { TalkEvent } from "../contract";

const CHECK_MS = 30_000;

/** Server-sent events for one page. It may stay open for days, so it is asked again and again whether the person may still see this. */
export function talkStream(watch: (closed: AbortSignal) => AsyncGenerator<TalkEvent>, gone: AbortSignal, stillAllowed: () => Promise<boolean>): ReadableStream<Uint8Array> {
  const page = new AbortController();
  const checking = setInterval(() => void stillAllowed().then((allowed) => { if (!allowed) close(); }), CHECK_MS);
  const close = () => {
    clearInterval(checking);
    page.abort();
    void events.return(undefined);
  };
  const events = watch(page.signal);
  if (gone.aborted) close();
  gone.addEventListener("abort", close, { once: true });
  const encoder = new TextEncoder();
  return new ReadableStream({
    async pull(controller) {
      try {
        const { done, value } = await events.next();
        if (!done && !page.signal.aborted) return controller.enqueue(encoder.encode(`data: ${JSON.stringify(value)}\n\n`));
        close();
        controller.close();
      } catch (error) {
        close();
        throw error;
      }
    },
    cancel: close,
  });
}
