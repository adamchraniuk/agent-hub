import { z } from "zod";
import { actingFor, person } from "@/lib/access";
import { budgetsFor } from "@/lib/agents/budgets";
import { readBody, respond } from "@/lib/respond";

export const dynamic = "force-dynamic";
const body = z.strictObject({ last: z.looseObject({}), name: z.string().max(80) });
/** The builds for other budgets, for a card that is on the screen. Nothing is saved and no run is made. */
export const POST = (request: Request) => respond(request, async () => {
  const { id } = await person(request, "guest");
  return budgetsFor(await readBody(request, body), await actingFor(id));
});
