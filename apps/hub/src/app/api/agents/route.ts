import { actingFor, person } from "@/lib/access";
import { agents, statusOf } from "@/lib/agents/registry";
import { AGENT_NAMES } from "@/lib/contract";
import { config } from "@/lib/config";
import { respond } from "@/lib/respond";

export const dynamic = "force-dynamic";
export const GET = (request: Request) =>
  respond(async () => {
    const who = await actingFor((await person(request, "user")).id);
    return {
      router: config.router(),
      agents: await Promise.all(agents.map(async (a) => ({ id: a.id, name: AGENT_NAMES[a.id], url: a.url(), examples: a.examples, ...(await statusOf(a, who)) }))),
    };
  });
