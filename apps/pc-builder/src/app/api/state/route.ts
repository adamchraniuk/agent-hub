import { auth } from "@/lib/server/access";
import { respond } from "@/lib/server/respond";
import { appState } from "@/lib/server/service";

export const dynamic = "force-dynamic";
export const GET = (request: Request) => respond(request, "user", async (who) => ({ ...(await appState()), account: { id: who.id, name: who.name, url: auth().loginUrl(`http://${request.headers.get("host")}/`) } }));
