import { person } from "@/lib/access";
import { z } from "zod";
import { tasks } from "@/lib/queue/shared";
import { readBody, respond } from "@/lib/respond";
import { store } from "@/lib/store/db";

const id = z.string().min(1).max(200);
const body = z.object({ conversationId: id, messageId: id, approvalId: id, approved: z.boolean() });
export const POST = (request: Request) => respond(request, async () => {
  const { id: owner } = await person(request, "guest");
  const decision = await readBody(request, body);
  await store().mustOwn(decision.conversationId, owner);
  return { runId: await tasks().decide(decision) };
});
