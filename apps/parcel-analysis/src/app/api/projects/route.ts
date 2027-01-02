import { listedProjects } from "@/lib/server/projects";
import { respond } from "@/lib/server/respond";

export const dynamic = "force-dynamic";
export const GET = (request: Request) => respond(request, "guest", async () => ({ projects: await listedProjects(request.signal) }));
