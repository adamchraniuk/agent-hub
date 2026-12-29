import { generateId } from "ai";
import type { HubWriter } from "../contract";

export function writeText(writer: HubWriter, text: string): void {
  const id = generateId();
  writer.write({ type: "text-start", id });
  writer.write({ type: "text-delta", id, delta: text });
  writer.write({ type: "text-end", id });
}

export const writeStatus = (writer: HubWriter, text: string) => writer.write({ type: "data-status", data: { text }, transient: true });
