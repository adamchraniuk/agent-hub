import { parcelParam, respond } from "@/lib/server/respond";
import { loadDrawing } from "@/lib/server/service";

export const GET = (request: Request) => respond(request, "guest", () => loadDrawing(parcelParam(request)));
