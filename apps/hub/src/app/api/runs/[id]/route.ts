import { say } from "language";
import { person } from "@/lib/access";
import { usageOfRun } from "model-usage";
import { z } from "zod";
import { AGENT_IDS } from "@/lib/contract";
import { mustOwnRun } from "@/lib/ownRun";
import { Forbidden, NotFound, readBody, respond } from "@/lib/respond";
import { store } from "@/lib/store/db";

type Params = { params: Promise<{ id: string }> };
const missing = () => new NotFound(say("Nie ma takiego przebiegu.", "There is no such run."));

export const GET = (request: Request, { params }: Params) =>
  respond(request, async () => {
    const who = await person(request, "admin");
    const run = await store().run((await params).id);
    if (!run) throw missing();
    return { ...run, usage: await usageOfRun(run.id), mine: (await store().ownerOf(run.conversationId)) === who.id };
  });

const body = z.union([
  z.strictObject({ mark: z.enum(["good", "bad"]).nullable() }),
  z.strictObject({ mark: z.literal("bad"), reason: z.string().trim().max(300), rightAgent: z.enum([...AGENT_IDS, "hub"]).nullable() }),
  z.strictObject({ fixed: z.literal(true) }),
]);
export const PATCH = (request: Request, { params }: Params) =>
  respond(request, async () => {
    const who = await person(request, "guest");
    const change = await readBody(request, body);
    const { id } = await params;
    if ("fixed" in change && who.role !== "admin") throw new Forbidden(say("Listę odpowiedzi do poprawy prowadzi administrator.", "Only an admin keeps the list of answers to fix."));
    if (who.role !== "admin") await mustOwnRun(id, who.id);
    if (!(await ("fixed" in change ? store().fixed(id) : store().mark(id, change.mark)))) throw missing();
    // Other words mean another test case.
    if ("reason" in change) await store().review(id, { reason: change.reason || undefined, rightAgent: change.rightAgent ?? undefined, caseAt: undefined });
    return {};
  });
