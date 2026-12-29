import { respond } from "@/lib/respond";
import { store } from "@/lib/store/db";

export const dynamic = "force-dynamic";
export const GET = (request: Request) =>
  respond(() => {
    const query = new URL(request.url).searchParams;
    if (query.has("fix")) return store().toFix();
    return store().runs({ agentId: query.get("agent") ?? undefined, conversationId: query.get("conversation") ?? undefined });
  });
