import { z } from "zod";
import { person } from "@/lib/access";
import { AGENT_IDS } from "@/lib/contract";
import { mustOwnRun } from "@/lib/ownRun";
import { tasks } from "@/lib/queue/shared";
import { readBody, respond } from "@/lib/respond";

const body = z.object({ agentId: z.enum(AGENT_IDS).optional() });
export const POST = (request: Request, { params }: { params: Promise<{ id: string }> }) =>
  respond(request, async () => {
    const { id } = await params;
    await mustOwnRun(id, (await person(request, "guest")).id);
    const { agentId } = await readBody(request, body);
    return { runId: await tasks().again(id, agentId) };
  });
