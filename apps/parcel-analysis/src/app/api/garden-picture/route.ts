import { z } from "zod";
import { gardenPicture, RATIOS } from "@/lib/server/gardenPicture";
import { readBody, respond } from "@/lib/server/respond";

export const maxDuration = 200;

const MAX_BODY = 4_100_000;
const wanted = z.object({
  id: z.string().max(80), variant: z.number().int().min(0).max(3), ratio: z.enum(RATIOS),
  moment: z.object({ month: z.number().int().min(1).max(12), hour: z.number().min(0).max(24), years: z.number().min(0).max(50) }),
  view: z.string().max(4_000_000).regex(/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/),
});

export const POST = (request: Request) =>
  respond(request, "user", async () => {
    const { id, variant, moment, view, ratio } = await readBody(request, wanted, MAX_BODY);
    const { image, type } = await gardenPicture(id, variant, moment, new Uint8Array(Buffer.from(view.slice(view.indexOf(",") + 1), "base64")), ratio, request.signal);
    return new Response(image as BodyInit, { headers: { "Content-Type": type, "Cache-Control": "no-store" } });
  });
