import { person } from "@/lib/access";
import { compareWithKept, panelResult } from "@/lib/panelResult";
import { readBody, respond } from "@/lib/respond";

export const dynamic = "force-dynamic";
export const POST = (request: Request) => respond(request, async () => {
  const { id } = await person(request, "guest");
  return compareWithKept(id, await readBody(request, panelResult));
});
