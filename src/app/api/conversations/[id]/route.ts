import { tasks } from "@/lib/queue/shared";
import { respond } from "@/lib/respond";
import { store } from "@/lib/store/db";

type Params = { params: Promise<{ id: string }> };

export const DELETE = (_: Request, { params }: Params) =>
  respond(async () => {
    const { id } = await params;
    await tasks().stopAll(id);
    store().deleteConversation(id);
    return { deleted: true };
  });
