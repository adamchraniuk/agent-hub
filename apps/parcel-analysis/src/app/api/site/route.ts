import { z } from "zod";
import { readBody, respond } from "@/lib/server/respond";
import { changeSite } from "@/lib/server/service";

const body = z.object({ id: z.string(), plots: z.array(z.string().max(60)).min(1).max(20), version: z.string().max(40).optional(), check: z.boolean().optional() });

export const POST = (request: Request) =>
  respond(request, "guest", async () => {
    const { id, plots, version, check } = await readBody(request, body);
    return changeSite(id, plots, version, check ?? false);
  });
