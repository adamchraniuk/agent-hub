import { z } from "zod";
import { readBody, respond } from "@/lib/server/respond";
import { store } from "@/lib/server/store";

const body = z.object({ id: z.string().max(100), version: z.string().max(100) });

export const POST = (request: Request) =>
  respond(request, "admin", async () => {
    const { id, version } = await readBody(request, body);
    return store().desk.restore(id, version);
  });
