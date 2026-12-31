import { say } from "language";
import { actingFor, person } from "@/lib/access";
import { waitingAt } from "@/lib/agents/waiting";
import { WAITING_AGENTS } from "@/lib/contract";
import { NotFound, respond } from "@/lib/respond";

export const dynamic = "force-dynamic";
export const GET = (request: Request, { params }: { params: Promise<{ agentId: string }> }) => respond(request, async () => {
  const { id } = await person(request, "guest");
  const { agentId } = await params;
  const agent = WAITING_AGENTS.find((one) => one === agentId);
  if (!agent) throw new NotFound(say("Tego agenta nie pytamy o to, co czeka.", "This agent is not asked what waits."));
  return waitingAt(agent, await actingFor(id));
});
