import { respond } from "@/lib/server/respond";
import { withoutSources } from "@/lib/server/species";
import { store } from "@/lib/server/store";

export const dynamic = "force-dynamic";
export const GET = (request: Request) => respond(request, "guest", async () => ({ species: withoutSources(await store().species.all()) }));
