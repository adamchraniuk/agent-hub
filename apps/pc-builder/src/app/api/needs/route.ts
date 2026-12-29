import { z } from "zod";
import { readBody, respond } from "@/lib/server/respond";
import { understand } from "@/lib/server/service";

const body = z.strictObject({ text: z.string().trim().min(5).max(2000) });
export const POST = (request: Request) => respond(request, "user", async () => understand((await readBody(request, body)).text, request.signal));
