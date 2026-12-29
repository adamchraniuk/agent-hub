import { person } from "@/lib/access";
import { mustOwnRun } from "@/lib/ownRun";
import { tasks } from "@/lib/queue/shared";
import { respond } from "@/lib/respond";

export const POST = (request: Request, { params }: { params: Promise<{ id: string }> }) => respond(request, async () => {
  const { id } = await params;
  const who = await person(request, "guest");
  if (who.role !== "admin") await mustOwnRun(id, who.id);
  return { stopped: await tasks().stop(id) };
});
