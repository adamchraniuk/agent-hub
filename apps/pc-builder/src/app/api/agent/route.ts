import { about } from "@/lib/chat/about";
import { respond } from "@/lib/server/respond";

export const dynamic = "force-dynamic";
export const GET = (request: Request) => respond(request, "agent", about);
