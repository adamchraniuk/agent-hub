import { type AgentId, type ArtifactData, type CardAct, type CardKind, cardsOf, type FileRef, type HubMessage } from "../contract";

export const textOf = (message: HubMessage | undefined): string =>
  (message?.parts ?? []).flatMap((p) => (p.type === "text" ? [p.text] : [])).join("\n").trim();

export const filesOf = (message: HubMessage | undefined): FileRef[] => (message?.parts ?? []).flatMap((p) => (p.type === "data-files" ? p.data : []));

export const actOf = (message: HubMessage | undefined): CardAct | undefined => (message?.parts ?? []).flatMap((p) => (p.type === "data-act" ? [p.data] : []))[0];

/** A name of a file comes from whoever made the file, so it must not look like a part of a prompt. */
const harmless = (name: string) => name.replace(/[<>[\]\s\p{C}]+/gu, " ").trim();

/** What a model reads of a message: its words, and the names of its files. */
export const saidIn = (message: HubMessage | undefined): string =>
  [textOf(message), filesOf(message).length && `[files: ${filesOf(message).map(({ name }) => harmless(name)).join(", ")}]`].filter(Boolean).join("\n");

/** Not `harmless`: a message may be code or a text to correct, so its lines and signs must stay. Only a "<" that could begin a tag of the prompt changes, to a sign that reads the same. */
export const withoutTags = (text: string) => text.replace(/<(?=[\s\p{C}/!?]*\p{L})/gu, "＜");
/** What a model copied from such a text, for the person and the agents. */
export const withTags = (text: string) => text.replaceAll("＜", "<");

export const activeAgent = (messages: HubMessage[]): AgentId | null => {
  const id = messages.findLast((m) => m.role === "assistant" && m.metadata && m.metadata.agentId !== "hub")?.metadata?.agentId;
  return id && id !== "hub" ? id : null;
};

/** What this agent was asked and what it answered, up to the given answer. An agent sees only its own part of a split message. */
export function threadOf(messages: HubMessage[], agentId: AgentId, untilId?: string): HubMessage[] {
  const thread: HubMessage[] = [];
  let question: HubMessage | undefined;
  let answered = false;
  for (const message of messages) {
    if (message.role === "user") [question, answered] = [message, false];
    else if (message.metadata?.agentId === agentId) {
      const { asked, continued } = message.metadata;
      if (question && !continued && asked) thread.push({ ...question, id: answered ? `${question.id}-${message.id}` : question.id, parts: [{ type: "text", text: asked }] });
      else if (question && !continued && !answered) thread.push(question);
      answered = true;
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

/** The plot in the window. None while the window shows the map. */
export function openPlot(messages: HubMessage[]): string | undefined {
  const part = messages.flatMap((m) => m.parts).findLast((p) => p.type === "data-parcel" || p.type === "data-map");
  return part?.type === "data-parcel" ? part.data.parcelId : undefined;
}

/** The last card that goes back to an agent, with the key of the Artifact that it is. Cards from before the Artifacts have no key. */
export function lastCard(thread: HubMessage[], agentId: AgentId): { data: unknown; artifact?: ArtifactData } | undefined {
  const kinds: readonly CardKind[] = cardsOf[agentId];
  const cards = thread.flatMap(({ parts }) => parts.flatMap((p) => kinds.flatMap((kind) => (p.type === `data-${kind}` && "data" in p ? [{ kind, data: p.data as unknown, parts }] : []))));
  const last = cards.at(-1);
  return last && { data: last.data, artifact: last.parts.flatMap((p) => (p.type === "data-artifact" && p.data.kind === last.kind ? [p.data] : [])).at(-1) };
}
