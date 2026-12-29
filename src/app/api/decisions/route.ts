import { z } from "zod";
import { tasks } from "@/lib/queue/shared";
import { readBody, respond } from "@/lib/respond";

const id = z.string().min(1).max(200);
const body = z.object({ conversationId: id, messageId: id, approvalId: id, approved: z.boolean() });
export const POST = (request: Request) => respond(async () => ({ runId: await tasks().decide(await readBody(request, body)) }));
