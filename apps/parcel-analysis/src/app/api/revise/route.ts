import { z } from "zod";
import { asTask } from "@/lib/server/gate";
import { readBody, respond } from "@/lib/server/respond";
import { reviseLayout } from "@/lib/server/service";

const body = z.object({ id: z.string(), variant: z.number().int().min(0), request: z.string().trim().max(1000) });

export const POST = (request: Request) =>
  respond(request, "guest", async () => {
    const { id, variant, request: change } = await readBody(request, body);
    return asTask(() => reviseLayout(id, variant, change, request.signal));
  });
