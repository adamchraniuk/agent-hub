import { z } from "zod";
import { photoFile, plantPictures } from "@/lib/server/pictures";
import { readBody, respond } from "@/lib/server/respond";

const wanted = z.object({ names: z.array(z.string().min(1).max(80).regex(/^[^\r\n<>]+$/)).max(50) });

export const POST = (request: Request) => respond(request, "guest", async () => plantPictures([...new Set((await readBody(request, wanted)).names)]));

export const GET = (request: Request) =>
  respond(request, "guest", async () => {
    const image = await photoFile(new URL(request.url).searchParams.get("name") ?? "");
    return image ? new Response(image as BodyInit, { headers: { "Content-Type": "image/jpeg", "Cache-Control": "private, max-age=86400" } }) : new Response(null, { status: 404 });
  });
