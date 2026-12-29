import { z } from "zod";
import { readBody, respond } from "@/lib/server/respond";
import { forPerson } from "@/lib/server/places";
import { understand } from "@/lib/server/service";

const body = z.strictObject({ text: z.string().trim().min(5).max(2000) });
export const POST = (request: Request) => respond(request, "user", async ({ id }) => {
  const { text } = await readBody(request, body);
  return forPerson(id, () => understand(text, request.signal));
});
