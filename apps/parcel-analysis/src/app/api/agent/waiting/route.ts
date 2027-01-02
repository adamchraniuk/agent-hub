import { respond } from "@/lib/server/respond";
import { waitingPlots } from "@/lib/server/waiting";

export const dynamic = "force-dynamic";
export const GET = (request: Request) => respond(request, "agent", waitingPlots);
