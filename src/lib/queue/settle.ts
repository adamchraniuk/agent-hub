import type { UIMessageChunk } from "ai";
import type { RunRecord, RunStatus } from "../contract";
import type { HubStore } from "../store/db";
import { fold } from "./fold";
import type { RunLog } from "./log";
import { interruptedText } from "./words";

/** Closes a task that nobody works on: saves what the agent managed to write and says why it ended. */
export async function settle(store: HubStore, log: RunLog, run: RunRecord, status: Extract<RunStatus, "aborted" | "interrupted">): Promise<void> {
  const saved = run.messageId ? store.message(run.conversationId, run.messageId) : null;
  const text = interruptedText(!!run.decides);
  if (saved) {
    const ending = (status === "aborted" ? { type: "message-metadata", messageMetadata: { ...saved.metadata, agentId: run.agentId, runId: run.id, stopped: true } } : { type: "data-problem", data: { text } }) as UIMessageChunk;
    store.saveMessage(run.conversationId, await fold([...(await log.all(run.id)), ending], saved));
  }
  store.saveRun({ ...run, status, error: status === "interrupted" ? text : undefined });
  await log.end(run.id);
}
