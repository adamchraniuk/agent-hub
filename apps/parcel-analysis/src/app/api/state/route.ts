import { TEAM } from "@/lib/project";
import { auth } from "@/lib/server/access";
import { pictureStatus } from "@/lib/server/gardenPicture";
import { respond } from "@/lib/server/respond";
import { listParcels, modelStatus } from "@/lib/server/service";
import { withoutSources } from "@/lib/server/species";
import { store } from "@/lib/server/store";
import { loadSkills } from "@/lib/skills";

export const dynamic = "force-dynamic";
export const GET = (request: Request) => respond(request, "guest", async (who) => ({ parcels: await listParcels(who.role === "admin"), account: { name: who.name, url: auth().loginUrl(`http://${request.headers.get("host")}/`) }, skills: await loadSkills(), species: withoutSources(await store().species.all()), pieces: await store().pieces.all(), model: modelStatus(), pictures: { ...pictureStatus(), allowed: who.role !== "guest" }, team: TEAM }));
