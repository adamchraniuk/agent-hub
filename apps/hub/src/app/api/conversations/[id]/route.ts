import { person } from "@/lib/access";
import { tasks } from "@/lib/queue/shared";
import { respond } from "@/lib/respond";
import { store } from "@/lib/store/db";

type Params = { params: Promise<{ id: string }> };

export const DELETE = (request: Request, { params }: Params) =>
  respond(request, async () => {
    const { id } = await params;
    await store().mustOwn(id, (await person(request, "guest")).id);
    await tasks().stopAll(id);
    await store().deleteConversation(id);
    return { deleted: true };
  });
