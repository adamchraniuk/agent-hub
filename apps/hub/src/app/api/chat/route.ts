import { mustUseApp, person } from "@/lib/access";
import { tasks } from "@/lib/queue/shared";
import { readBody, respond } from "@/lib/respond";
import { chatRequest } from "@/lib/turn";

export const POST = (request: Request) => respond(request, async () => {
  const who = await person(request, "guest");
  const asked = await readBody(request, chatRequest);
  if (asked.app) mustUseApp(who, asked.app);
  return { runId: await tasks().ask({ ...asked, owner: who.id }) };
});
