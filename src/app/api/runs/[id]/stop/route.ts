import { tasks } from "@/lib/queue/shared";
import { respond } from "@/lib/respond";

export const POST = (_: Request, { params }: { params: Promise<{ id: string }> }) => respond(async () => ({ stopped: await tasks().stop((await params).id) }));
