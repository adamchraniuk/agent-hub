import { person } from "@/lib/access";
import { tasks } from "@/lib/queue/shared";
import { readBody, respond } from "@/lib/respond";
import { chatRequest } from "@/lib/turn";

export const POST = (request: Request) => respond(request, async () => {
  const { id: owner } = await person(request, "guest");
  return { runId: await tasks().ask({ ...(await readBody(request, chatRequest)), owner }) };
});
