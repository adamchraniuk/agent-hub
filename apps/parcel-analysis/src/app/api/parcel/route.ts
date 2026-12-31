import { parcelParam, respond } from "@/lib/server/respond";
import { loadCard, loadProject, sitesWith } from "@/lib/server/service";

export const GET = (request: Request) =>
  respond(request, "guest", async () => {
    const id = parcelParam(request);
    const { card, stale } = await loadCard(id, new URL(request.url).searchParams.get("refresh") === "1");
    return { card, stale, project: await loadProject(id), within: await sitesWith(id) };
  });
