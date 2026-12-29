import { tasks } from "@/lib/queue/shared";
import { readBody, respond } from "@/lib/respond";
import { chatRequest } from "@/lib/turn";

export const POST = (request: Request) => respond(async () => ({ runId: await tasks().ask(await readBody(request, chatRequest)) }));
