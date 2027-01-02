import { actingFor, person } from "@/lib/access";
import { mustWait, waitingAt } from "@/lib/agents/waiting";
import { respond } from "@/lib/respond";
import { store } from "@/lib/store/db";
import { withLater } from "@/lib/waiting/later";

export const dynamic = "force-dynamic";
export const GET = (request: Request, { params }: { params: Promise<{ agentId: string }> }) => respond(request, async () => {
  const { id } = await person(request, "guest");
  const agent = mustWait((await params).agentId);
  const { things, ...rest } = await waitingAt(agent, await actingFor(id));
  return { ...rest, things: withLater(things, await store().later.of(id)) };
});
