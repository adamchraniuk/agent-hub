import { say } from "language";
import { person } from "@/lib/access";
import { caseFrom, saveCase } from "@/lib/cases";
import { Conflict, NotFound, respond } from "@/lib/respond";
import { store } from "@/lib/store/db";

export const POST = (request: Request, { params }: { params: Promise<{ id: string }> }) =>
  respond(request, async () => {
    await person(request, "admin");
    const run = await store().run((await params).id);
    const messages = run && (await store().messages(run.conversationId));
    if (!run || !messages || !run.messageId) throw new NotFound(say("Nie ma takiego przebiegu.", "There is no such run."));
    if (run.mark !== "bad") throw new Conflict(say("Przypadek powstaje z odpowiedzi ocenionej jako zła.", "A case is made from an answer marked as bad."));
    const file = saveCase(caseFrom(run, messages));
    await store().review(run.id, { caseAt: new Date().toISOString() });
    return { file };
  });
