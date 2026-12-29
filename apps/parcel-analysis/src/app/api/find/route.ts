import { say } from "language";
import { BadRequest, respond } from "@/lib/server/respond";
import { search } from "@/lib/server/service";

export const GET = (request: Request) =>
  respond(request, "guest", async () => {
    const text = new URL(request.url).searchParams.get("q")?.trim() ?? "";
    if (text.length < 3 || text.length > 200) throw new BadRequest(say("Podaj adres, współrzędne albo numer działki.", "Give an address, coordinates or a plot number."));
    return search(text, request.signal);
  });
