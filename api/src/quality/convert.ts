import { getToolName, isTextUIPart, isToolUIPart, type UIMessage } from "ai";
import type { Conversation, ConversationTurn } from "../../../shared/types.ts";
import { NO_LOOKUP } from "../agent/noLookup.ts";

const TITLE_LENGTH = 60;

export const DECLINED_TOOL_ERROR = "Not run: the customer declined this request.";
export const STOPPED_TOOL_PREFIX = "Not run: the app stopped this call before asking the customer. ";

/** The error a call carries when the app denied it on its own, with the reason the model was given. */
export function stoppedToolError(reason: string | undefined): string {
  return `${STOPPED_TOOL_PREFIX}${reason ?? ""}`.trimEnd();
}

export function truncate(text: string, length = TITLE_LENGTH): string {
  const flat = text.replace(/\s+/g, " ").trim();
  return flat.length <= length ? flat : `${flat.slice(0, length - 1).trimEnd()}…`;
}

export function turnsFromMessages(messages: Pick<UIMessage, "role" | "parts">[]): ConversationTurn[] {
  const turns: ConversationTurn[] = [];
  for (const message of messages) {
    if (message.role !== "user" && message.role !== "assistant") continue;
    const speaker = message.role === "user" ? "customer" : "assistant";
    for (const part of message.parts) {
      if (isTextUIPart(part)) {
        if (part.text.trim()) turns.push({ type: "message", speaker, text: part.text });
        continue;
      }
      if (!isToolUIPart(part)) continue;
      const tool = getToolName(part);
      if (tool === NO_LOOKUP) continue;
      const approved = "approval" in part && part.approval?.approved === true && !part.approval.isAutomatic;
      const confirmed = approved ? { approvedByCustomer: true as const } : {};
      if (part.state === "output-available") {
        turns.push({ type: "tool", tool, input: part.input, output: part.output, ...confirmed });
      } else if (part.state === "output-error") {
        turns.push({ type: "tool", tool, input: part.input, error: part.errorText, ...confirmed });
      } else if (part.state === "output-denied") {
        // A declined request never ran, and a judge has to see that: "your order request is sent" after it is a false claim.
        // A call the app stopped itself was never shown to the customer, so it must not read as their decision.
        const stopped = part.approval.isAutomatic === true;
        const error = stopped ? stoppedToolError(part.approval.reason) : DECLINED_TOOL_ERROR;
        turns.push({ type: "tool", tool, input: part.input, error, notRun: stopped ? "app_stopped" : "customer_declined" });
      }
      // Any other state is a call that has not finished, such as one still waiting for the customer's approval.
    }
  }
  return turns;
}

export function conversationFromChat(
  chatId: string,
  messages: Pick<UIMessage, "role" | "parts">[],
  startedAt: Date,
): Conversation | undefined {
  const turns = turnsFromMessages(messages);
  const first = turns.find((turn) => turn.type === "message" && turn.speaker === "customer");
  if (!first || first.type !== "message") return undefined;
  return {
    id: `CH-${chatId}`,
    kind: "customer_chat",
    title: truncate(first.text),
    startedAt: startedAt.toISOString(),
    source: "chat",
    turns,
  };
}
