import { inSpoken, say } from "language";
import { BadRequest, respond } from "@/lib/server/respond";
import { ParcelNotFound, placeAt } from "@/lib/sources/uldk";

export const GET = (request: Request) =>
  respond(request, "guest", async () => {
    const query = new URL(request.url).searchParams;
    const [lng, lat] = [Number(query.get("lng")), Number(query.get("lat"))];
    if (!(lng > 14 && lng < 24.3 && lat > 48.9 && lat < 55)) throw new BadRequest(say("Punkt leży poza Polską.", "The point is outside Poland."));
    const place = await placeAt([lng, lat]);
    if (!place) throw new ParcelNotFound(say("W tym punkcie rejestr jej nie pokazuje.", "The register shows none at this point."));
    const where = inSpoken(place.where);
    return { ...place, where, label: where };
  });
