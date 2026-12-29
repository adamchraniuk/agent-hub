import { readUIMessageStream, type UIMessageChunk } from "ai";
import type { HubMessage } from "../contract";

/** The answer as it stands after these chunks, on top of what was saved before the task began. */
export async function fold(chunks: UIMessageChunk[], saved: HubMessage): Promise<HubMessage> {
  let result = saved;
  const stream = new ReadableStream<UIMessageChunk>({ start(c) { chunks.forEach((chunk) => c.enqueue(chunk)); c.close(); } });
  for await (const next of readUIMessageStream<HubMessage>({ stream, message: structuredClone(saved), onError: () => {} })) result = next;
  return result;
}

export const noteOf = (chunks: UIMessageChunk[]): string | undefined => {
  const status = chunks.findLast((c) => c.type === "data-status") as { data?: { text?: string } } | undefined;
  return status?.data?.text;
};
