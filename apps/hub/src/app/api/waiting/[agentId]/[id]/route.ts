import { actingFor, person } from "@/lib/access";
import { mustWait, settleAt, settling } from "@/lib/agents/waiting";
import { readBody, respond } from "@/lib/respond";

export const POST = (request: Request, { params }: { params: Promise<{ agentId: string; id: string }> }) => respond(request, async () => {
  const { id: owner } = await person(request, "guest");
  const { agentId, id } = await params;
  const agent = mustWait(agentId);
  await settleAt(agent, id, await readBody(request, settling), await actingFor(owner));
  return {};
});
