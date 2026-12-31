import { say } from "language";
import { GRAPH } from "@/lib/flow/graph";
import { FILES } from "@/lib/server/messageFiles";
import { respond } from "@/lib/server/respond";
import { modelStatus } from "@/lib/server/service";

export const dynamic = "force-dynamic";
/** What another app on this computer needs to know to talk to this agent and to draw how it works. */
export const GET = (request: Request) => respond(request, "agent", async () => {
  const { ready, name, message } = modelStatus();
  return { protocol: 1, id: "parcel", name: say("Działki", "Plots"), model: { ready, name, message }, skills: true, files: FILES, graph: GRAPH, example: null, editor: "/?embed=1&parcel=" };
});
