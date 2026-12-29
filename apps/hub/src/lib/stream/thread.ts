import type { AgentId, HubData, HubMessage } from "../contract";

export const textOf = (message: HubMessage | undefined): string =>
  (message?.parts ?? []).flatMap((p) => (p.type === "text" ? [p.text] : [])).join("\n").trim();

export const activeAgent = (messages: HubMessage[]): AgentId | null => {
  const id = messages.findLast((m) => m.role === "assistant" && m.metadata && m.metadata.agentId !== "hub")?.metadata?.agentId;
  return id && id !== "hub" ? id : null;
};

/** What this agent was asked and what it answered, up to the given answer. An agent sees only its own part of a split message. */
export function threadOf(messages: HubMessage[], agentId: AgentId, untilId?: string): HubMessage[] {
  const thread: HubMessage[] = [];
  let question: HubMessage | undefined;
  for (const message of messages) {
    if (message.role === "user") question = message;
    else if (message.metadata?.agentId === agentId) {
      const { asked } = message.metadata;
      if (question) thread.push(asked ? { ...question, parts: [{ type: "text", text: asked }] } : question);
      question = undefined;
      if (message.parts.length) thread.push(message);
    }
    if (message.id === untilId) break;
  }
  return thread;
}

/** The conversation as it was when the user wrote the message that this answer belongs to. */
export function untilQuestion(messages: HubMessage[], answerId: string): HubMessage[] {
  const at = messages.findIndex((m) => m.id === answerId);
  return messages.slice(0, messages.findLastIndex((m, i) => i < at && m.role === "user") + 1);
}

export function lastData<K extends "pcBuilds" | "parcel" | "text">(thread: HubMessage[], name: K): HubData[K] | undefined {
  const part = thread.flatMap((m) => m.parts).findLast((p) => p.type === `data-${name}`);
  return part && "data" in part ? (part.data as HubData[K]) : undefined;
}
