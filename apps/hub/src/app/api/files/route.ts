import { fromThisApp } from "auth-client";
import { say } from "language";
import { actingFor, person } from "@/lib/access";
import type { Acting } from "@/lib/contract";
import { filesOffers, passFile } from "@/lib/passFile";
import { Forbidden, respond } from "@/lib/respond";

export const dynamic = "force-dynamic";

const forPerson = async (request: Request, work: (who: Acting) => Promise<object>) => {
  const response = await respond(request, async () => {
    if (!fromThisApp(request.headers)) throw new Forbidden(say("Hub działa tylko lokalnie.", "The hub works only on this computer."));
    return work(await actingFor((await person(request, "guest")).id));
  });
  response.headers.set("X-Content-Type-Options", "nosniff");
  response.headers.set("Cross-Origin-Resource-Policy", "same-origin");
  return response;
};
export const GET = (request: Request) => forPerson(request, filesOffers);
export const POST = (request: Request) => forPerson(request, (who) => passFile(request, who));
