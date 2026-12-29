import { BadRequest, respond } from "@/lib/server/respond";
import { search } from "@/lib/server/service";

export const GET = (request: Request) =>
  respond(async () => {
    const text = new URL(request.url).searchParams.get("q")?.trim() ?? "";
    if (text.length < 3 || text.length > 200) throw new BadRequest("Podaj adres, współrzędne albo numer działki.");
    return search(text);
  });
