import { BadRequest, respond } from "@/lib/server/respond";
import { ParcelNotFound, placeAt } from "@/lib/sources/uldk";

export const GET = (request: Request) =>
  respond(request, "guest", async () => {
    const query = new URL(request.url).searchParams;
    const [lng, lat] = [Number(query.get("lng")), Number(query.get("lat"))];
    if (!(lng > 14 && lng < 24.3 && lat > 48.9 && lat < 55)) throw new BadRequest("Punkt leży poza Polską.");
    const place = await placeAt([lng, lat]);
    if (!place) throw new ParcelNotFound("W tym punkcie rejestr jej nie pokazuje.");
    return { ...place, label: place.where };
  });
