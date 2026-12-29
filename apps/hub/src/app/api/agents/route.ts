import { inSpoken, say } from "language";
import { actingFor, person } from "@/lib/access";
import { agents, statusOf } from "@/lib/agents/registry";
import { agentNames } from "@/lib/contract";
import { config } from "@/lib/config";
import { respond } from "@/lib/respond";

export const dynamic = "force-dynamic";
export const GET = (request: Request) =>
  respond(request, async () => {
    const who = await actingFor((await person(request, "user")).id);
    return {
      router: config.router(),
      agents: await Promise.all(agents.map(async (a) => ({ id: a.id, name: agentNames(say)[a.id], url: a.url(), examples: inSpoken(a.examples), ...(await statusOf(a, who)) }))),
    };
  });
