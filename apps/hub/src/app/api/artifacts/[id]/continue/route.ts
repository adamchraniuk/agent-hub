import { z } from "zod";
import { person } from "@/lib/access";
import { tasks } from "@/lib/queue/shared";
import { readBody, respond } from "@/lib/respond";
import { store } from "@/lib/store/db";

type Params = { params: Promise<{ id: string }> };
const body = z.strictObject({ version: z.number().int().min(1).max(1e9) });
export const POST = (request: Request, { params }: Params) => respond(request, async () => {
  const { id: owner } = await person(request, "guest");
  const { version } = await readBody(request, body);
  const conversationId = await store().goOnFrom((await params).id, version, owner);
  await tasks().log.changed(conversationId).catch(() => {});
  return { conversationId };
});
