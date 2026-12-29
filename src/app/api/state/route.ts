import { TEAM } from "@/lib/project";
import { respond } from "@/lib/server/respond";
import { listParcels, modelStatus } from "@/lib/server/service";
import { loadSkills } from "@/lib/skills";

export const dynamic = "force-dynamic";
export const GET = () => respond(async () => ({ parcels: await listParcels(), skills: await loadSkills(), model: modelStatus(), team: TEAM }));
