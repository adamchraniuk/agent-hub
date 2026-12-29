import type { Identity } from "auth-client";
import type { AgentMessage } from "../agent/agent.ts";
import type { OnToolCall } from "../agent/tools.ts";
import { conversationFromChat } from "../quality/convert.ts";
import type { QualityStore } from "../quality/store.ts";

export type ChatOwner = Pick<Identity, "id" | "guests">;

export interface ChatObserver {
  onToolCall: OnToolCall;
  onError: (error: unknown) => void;
  /** Called with the whole chat, the new answer included, after each response that completed; not after a failed or aborted one. The stream stays open until it is done. */
  onConversation: (chat: { chatId: string; messages: AgentMessage[]; who: ChatOwner }) => unknown;
}

// Only what is named here is logged, so a new field of a tool stays out of the log until somebody decides otherwise.
const LOGGED_FIELDS = new Set([
  "query", "product", "device", "code", "cartridgeCode", "kind", "sku", "skus", "exclude", "quantity", "limit",
  "customerId", "requestId", "afterRequestId", "relatedOrderId", "customerConfirmed", "separateCompany", "accountAddress", "receipt", "secondRequest",
]);

function forLog(value: unknown, logged = false): unknown {
  if (Array.isArray(value)) return value.map((item) => forLog(item, logged));
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([field, inner]) => [field, forLog(inner, LOGGED_FIELDS.has(field))]));
  return logged || value === undefined ? value : "[redacted]";
}

// Tool names and inputs only: what the customer and the assistant wrote stays out of the server log,
// and so does everything that says who the customer is or where they are.
export function logAndSave(store: QualityStore): ChatObserver {
  return {
    onToolCall(trace) {
      const input = JSON.stringify(forLog(trace.input));
      const failure = trace.failure instanceof Error ? ` ${trace.failure.name}: ${trace.failure.message}` : "";
      console.log(`chat tool ${trace.tool} ${trace.ok ? "ok" : "failed"} ${trace.durationMs}ms ${input}${failure}`);
    },
    onError(error) {
      console.warn(`chat failed: ${error instanceof Error ? `${error.name}: ${error.message}` : "unknown error"}`);
    },
    async onConversation({ chatId, messages, who }) {
      const conversation = conversationFromChat(chatId, messages, new Date());
      if (!conversation) return;
      try {
        const saved = await store.saveConversation({ ...conversation, owner: who.id }, who.guests);
        if (!saved) console.warn("chat not recorded: it belongs to somebody else");
      } catch (error) {
        // The customer has the answer already, and a lost recording must not take it back.
        console.warn(`chat not recorded: ${error instanceof Error ? `${error.name}: ${error.message}` : "unknown error"}`);
      }
    },
  };
}
