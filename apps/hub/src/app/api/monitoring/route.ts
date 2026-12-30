import { person } from "@/lib/access";
import type { HubLoad } from "@/lib/contract";
import { tasks } from "@/lib/queue/shared";
import { respond } from "@/lib/respond";
import { store } from "@/lib/store/db";

export const dynamic = "force-dynamic";
export const GET = (request: Request) => respond(request, async (): Promise<HubLoad> => {
  await person(request, "admin");
  const [load, atWork] = await Promise.all([tasks().load(), store().monitoring.atWork()]);
  return { ...load, tasks: atWork };
});
