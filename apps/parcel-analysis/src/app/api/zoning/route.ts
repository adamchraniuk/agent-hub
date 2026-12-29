import { z } from "zod";
import { asTask } from "@/lib/server/gate";
import { readBody, respond } from "@/lib/server/respond";
import { readZoning } from "@/lib/server/service";

const body = z.object({ id: z.string() });

export const POST = (request: Request) => respond(request, "guest", () => asTask(async () => readZoning((await readBody(request, body)).id, request.signal)));
