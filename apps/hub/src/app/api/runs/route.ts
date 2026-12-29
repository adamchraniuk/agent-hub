import { person } from "@/lib/access";
import { respond } from "@/lib/respond";
import { store } from "@/lib/store/db";

export const dynamic = "force-dynamic";
export const GET = (request: Request) =>
  respond(request, async () => {
    const query = new URL(request.url).searchParams;
    const conversation = query.get("conversation");
    // The chat shows the owner's marks. The log of everybody's work is for admins.
    const who = await person(request, conversation && !query.has("fix") ? "guest" : "admin");
    if (conversation && who.role !== "admin") await store().mustOwn(conversation, who.id);
    if (query.has("fix")) return store().toFix();
    return store().runs({ agentId: query.get("agent") ?? undefined, conversationId: conversation ?? undefined });
  });
