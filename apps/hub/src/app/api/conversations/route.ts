import { say } from "language";
import { person } from "@/lib/access";
import { AGENT_IDS } from "@/lib/contract";
import { BadRequest, respond } from "@/lib/respond";
import { store } from "@/lib/store/db";

export const dynamic = "force-dynamic";
export const GET = (request: Request) => respond(request, async () => {
  const { id } = await person(request, "guest");
  const asked = new URL(request.url).searchParams.get("agent");
  const agent = AGENT_IDS.find((one) => one === asked);
  if (asked && !agent) throw new BadRequest(say("Nie ma takiego agenta.", "There is no such agent."));
  return store().conversations(id, agent);
});
