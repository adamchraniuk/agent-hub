import { caseFrom, saveCase } from "@/lib/cases";
import { Conflict, NotFound, respond } from "@/lib/respond";
import { store } from "@/lib/store/db";

export const POST = (_: Request, { params }: { params: Promise<{ id: string }> }) =>
  respond(async () => {
    const run = store().run((await params).id);
    const messages = run && store().messages(run.conversationId);
    if (!run || !messages || !run.messageId) throw new NotFound("Nie ma takiego przebiegu.");
    if (run.mark !== "bad") throw new Conflict("Przypadek powstaje z odpowiedzi ocenionej jako zła.");
    const file = saveCase(caseFrom(run, messages));
    store().review(run.id, { caseAt: new Date().toISOString() });
    return { file };
  });
