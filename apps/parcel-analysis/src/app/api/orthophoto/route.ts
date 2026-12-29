import { parcelParam, respond } from "@/lib/server/respond";
import { loadOrthophoto } from "@/lib/server/service";

export const GET = (request: Request) =>
  respond(request, "guest", async () => new Response((await loadOrthophoto(parcelParam(request))) as BodyInit, { headers: { "Content-Type": "image/jpeg", "Cache-Control": "private, max-age=3600" } }));
