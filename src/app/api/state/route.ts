import { respond } from "@/lib/server/respond";
import { appState } from "@/lib/server/service";

export const dynamic = "force-dynamic";
export const GET = () => respond(appState);
