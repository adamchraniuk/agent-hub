import { say } from "language";
import { NotFound } from "./respond";
import { store } from "./store/db";

/** A task belongs to whoever owns its conversation. */
export function mustOwnRun(runId: string, person: string): void {
  const run = store().run(runId);
  if (!run || store().ownerOf(run.conversationId) !== person) throw new NotFound(say("Nie ma takiego przebiegu.", "There is no such run."));
}
