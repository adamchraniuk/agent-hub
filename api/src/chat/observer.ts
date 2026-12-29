import type { AgentMessage } from "../agent/agent.ts";
import type { OnToolCall } from "../agent/tools.ts";
import { conversationFromChat } from "../quality/convert.ts";
import type { QualityStore } from "../quality/store.ts";

export interface ChatObserver {
  onToolCall: OnToolCall;
  onError: (error: unknown) => void;
  /** Called with the whole chat, the new answer included, after each response that completed; not after a failed or aborted one. */
  onConversation: (chat: { chatId: string; messages: AgentMessage[] }) => void;
}

const PERSONAL_FIELDS = new Set(["contactName", "taxId", "email", "phone", "proof"]);

// Tool names and inputs only: what the customer and the assistant wrote stays out of the server log,
// and so do the identifiers a customer proves their account with.
export function logAndSave(store: QualityStore): ChatObserver {
  return {
    onToolCall(trace) {
      const input = JSON.stringify(trace.input, (field, value) => (PERSONAL_FIELDS.has(field) ? "[redacted]" : value));
      console.log(`chat tool ${trace.tool} ${trace.ok ? "ok" : "failed"} ${trace.durationMs}ms ${input}`);
    },
    onError(error) {
      console.warn(`chat failed: ${error instanceof Error ? `${error.name}: ${error.message}` : "unknown error"}`);
    },
    onConversation({ chatId, messages }) {
      const conversation = conversationFromChat(chatId, messages, new Date());
      if (conversation) store.saveConversation(conversation);
    },
  };
}
