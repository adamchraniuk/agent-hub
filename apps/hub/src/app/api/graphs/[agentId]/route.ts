import { say } from "language";
import { actingFor, person } from "@/lib/access";
import { northdeskConversation, northdeskGraph } from "@/lib/agents/northdesk";
import { aboutAgent } from "@/lib/agents/protocol";
import { agents } from "@/lib/agents/registry";
import { runGraph } from "@/lib/graphs";
import { NotFound, respond } from "@/lib/respond";
import { store } from "@/lib/store/db";

export const dynamic = "force-dynamic";
export const GET = (request: Request, { params }: { params: Promise<{ agentId: string }> }) =>
  respond(request, async () => {
    const { id } = await person(request, "admin");
    const { agentId } = await params;
    const wanted = new URL(request.url).searchParams.get("source");
    if (agentId === "hub") return runGraph(store(), agentId, wanted);
    const who = await actingFor(id);
    const agent = agents.find((a) => a.id === agentId);
    if (!agent) throw new NotFound(say("Nie ma takiego grafu.", "There is no such graph."));
    if (agent.id !== "northdesk") return runGraph(store(), agent.id, wanted, await aboutAgent(agent, who));
    const run = wanted?.startsWith("run:") ? await store().run(wanted.slice("run:".length)) : null;
    return northdeskGraph(run ? northdeskConversation(run.conversationId) : wanted, who);
  });
