import { z } from "zod";
import { asTask } from "@/lib/server/gate";
import { readBody, respond } from "@/lib/server/respond";
import { readZoning } from "@/lib/server/service";

const body = z.object({ id: z.string(), again: z.boolean().optional() });

export const POST = (request: Request) => respond(request, "guest", () => asTask(async () => {
  const { id, again } = await readBody(request, body);
  return readZoning(id, request.signal, undefined, again);
}));
