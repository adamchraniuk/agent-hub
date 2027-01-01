import { person } from "@/lib/access";
import { respond } from "@/lib/respond";
import { ownCards } from "@/lib/waiting/cards";

export const dynamic = "force-dynamic";
export const GET = (request: Request) => respond(request, async () => ownCards((await person(request, "guest")).id));
