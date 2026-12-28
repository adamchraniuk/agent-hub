import type { Conversation, FlowGraph } from "../../../shared/types.ts";
import { TOOL_APPROVAL, type SalesTools } from "../agent/tools.ts";
import { buildFlowGraph } from "./graph.ts";
import { replayConversation } from "./replay.ts";

export type FlowRouteDeps = {
  tools: SalesTools;
  getConversation: (conversationId: string) => Conversation | undefined;
};

/** Routes under /api/flow; undefined when the path is not one of them. */
export function handleFlow(request: Request, path: string[], { tools, getConversation }: FlowRouteDeps): Response | undefined {
  if (request.method !== "GET") return undefined;
  const [resource, id] = path;
  if (!resource) {
    const graph: FlowGraph = buildFlowGraph(tools, TOOL_APPROVAL);
    return Response.json(graph);
  }
  if (resource === "conversations" && id) {
    const conversation = getConversation(id);
    if (!conversation) return Response.json({ error: `Not found: conversation ${id}` }, { status: 404 });
    return Response.json(replayConversation(conversation));
  }
  return undefined;
}
