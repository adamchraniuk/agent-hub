import { person } from "@/lib/access";
import { panelResult, saveFromPanel } from "@/lib/panelResult";
import { readBody, respond } from "@/lib/respond";
import { store } from "@/lib/store/db";

export const dynamic = "force-dynamic";
export const GET = (request: Request) => respond(request, async () => store().artifacts.list((await person(request, "guest")).id));
export const POST = (request: Request) => respond(request, async () => {
  const { id } = await person(request, "guest");
  return saveFromPanel(id, await readBody(request, panelResult));
});
