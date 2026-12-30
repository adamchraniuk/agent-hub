import { z } from "zod";
import { readBody, respond } from "@/lib/server/respond";
import { store } from "@/lib/server/store";

const body = z.object({ id: z.string().max(100), version: z.string().max(100), hidden: z.boolean() });

export const POST = (request: Request) =>
  respond(request, "admin", async (who) => {
    const { id, version, hidden } = await readBody(request, body);
    return store().desk.hide(id, version, hidden, who.name || who.id);
  });
