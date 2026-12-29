import { agents, statusOf } from "@/lib/agents/registry";
import { AGENT_NAMES } from "@/lib/contract";
import { config } from "@/lib/config";
import { respond } from "@/lib/respond";

export const dynamic = "force-dynamic";
export const GET = () =>
  respond(async () => ({
    router: config.router(),
    agents: await Promise.all(agents.map(async (a) => ({ id: a.id, name: AGENT_NAMES[a.id], url: a.url(), examples: a.examples, ...(await statusOf(a)) }))),
  }));
