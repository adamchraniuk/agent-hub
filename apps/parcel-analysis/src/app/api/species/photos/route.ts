import { say } from "language";
import { BadRequest, respond } from "@/lib/server/respond";
import { picturesNamed } from "@/lib/sources/pictures";

export const GET = (request: Request) =>
  respond(request, "admin", async () => {
    const latin = new URL(request.url).searchParams.get("latin")?.trim() ?? "";
    if (!latin || latin.length > 80) throw new BadRequest(say("Podaj najpierw nazwę łacińską.", "Give the Latin name first."));
    return { photos: await picturesNamed(latin) };
  });
