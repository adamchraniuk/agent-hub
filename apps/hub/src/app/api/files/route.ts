import { actingFor, person } from "@/lib/access";
import { filesOffers, passFile } from "@/lib/passFile";
import { respond } from "@/lib/respond";

export const dynamic = "force-dynamic";
/** Which files can be added to a message now. */
export const GET = (request: Request) => respond(request, async () => filesOffers(await actingFor((await person(request, "guest")).id)));
export const POST = (request: Request) => respond(request, async () => passFile(request, await actingFor((await person(request, "guest")).id)));
