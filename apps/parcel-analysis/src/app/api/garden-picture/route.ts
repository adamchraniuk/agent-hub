import { z } from "zod";
import { gardenPicture, RATIOS } from "@/lib/server/gardenPicture";
import { readBody, respond } from "@/lib/server/respond";

export const maxDuration = 200;

const MAX_BODY = 7_200_000;
const jpeg = (longest: number) => z.string().max(longest).regex(/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/);
const bytes = (url: string) => new Uint8Array(Buffer.from(url.slice(url.indexOf(",") + 1), "base64"));
const wanted = z.object({
  id: z.string().max(80), variant: z.number().int().min(0).max(3), ratio: z.enum(RATIOS),
  moment: z.object({ month: z.number().int().min(1).max(12), hour: z.number().min(0).max(24), years: z.number().min(0).max(50) }),
  view: jpeg(4_000_000),
  board: z.object({ image: jpeg(3_000_000), photos: z.array(z.string().min(1).max(80)).max(50) }).optional(),
});

export const POST = (request: Request) =>
  respond(request, "user", async () => {
    const { id, variant, moment, view, board, ratio } = await readBody(request, wanted, MAX_BODY);
    const { image, type } = await gardenPicture(id, variant, moment, bytes(view), board && { image: bytes(board.image), photos: board.photos }, ratio, request.signal);
    return new Response(image as BodyInit, { headers: { "Content-Type": type, "Cache-Control": "no-store" } });
  });
