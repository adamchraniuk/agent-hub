import { tasks } from "@/lib/queue/shared";

export const dynamic = "force-dynamic";
/** Server-sent events: the browser connects again by itself and gets the whole conversation from the beginning. */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const page = new AbortController();
  request.signal.addEventListener("abort", () => page.abort(), { once: true });
  const events = tasks().watch((await params).id, page.signal);
  const encoder = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    async pull(controller) {
      const { done, value } = await events.next();
      if (done) controller.close();
      else controller.enqueue(encoder.encode(`data: ${JSON.stringify(value)}\n\n`));
    },
    cancel() { page.abort(); },
  });
  return new Response(body, { headers: { "Content-Type": "text/event-stream", "Cache-Control": "no-store", "X-Accel-Buffering": "no" } });
}
