import { person } from "@/lib/access";
import { respond } from "@/lib/respond";
import { store } from "@/lib/store/db";

export const dynamic = "force-dynamic";
export const GET = (request: Request) => respond(async () => store().conversations((await person(request, "guest")).id));
