import { person } from "@/lib/access";
import { tasks } from "@/lib/queue/shared";
import { respond, Unavailable } from "@/lib/respond";
import { store } from "@/lib/store/db";
import { talkStream } from "@/lib/stream/talkStream";

export const dynamic = "force-dynamic";
/** The browser connects again by itself and gets the whole conversation from the beginning. */
export const GET = (request: Request, { params }: { params: Promise<{ id: string }> }) => respond(request, async () => {
  const { id } = await params;
  const headers = new Headers(request.headers);
  const allowed = async () => store().mustOwn(id, (await person({ headers }, "guest")).id);
  await allowed();
  // While the login is down nobody can be turned away for good, so the page keeps what it has.
  const stillAllowed = () => allowed().then(() => true, (error: unknown) => error instanceof Unavailable);
  const body = talkStream((closed) => tasks().watch(id, closed), request.signal, stillAllowed);
  return new Response(body, { headers: { "Content-Type": "text/event-stream", "Cache-Control": "no-store", "X-Accel-Buffering": "no" } });
});
