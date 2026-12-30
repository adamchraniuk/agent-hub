import { say } from "language";
import type { CompanyMessage, InvoicesCard, MonthReport } from "../../../shared/types";

type Chunk = { type: "data-status"; data: { text: string } } | { type: "data-invoices"; data: InvoicesCard } | { type: "data-monthReport"; data: MonthReport } | { type: "data-companyMessage"; data: CompanyMessage } | { type: "text-delta"; delta: string } | { type: "error"; errorText: string } | { type: "" };
/** What goes back to the agent with the next message. */
export type Card = InvoicesCard | MonthReport | CompanyMessage;
const broken = () => say("Agent nie dokończył odpowiedzi. Spróbuj ponownie.", "The agent did not finish the answer. Try again.");

/** One question to the agent, in the protocol that the hub speaks too. */
export async function chat(text: string, last: Card | null, signal: AbortSignal, onStatus: (status: string) => void) {
  const answer = { text: "", card: null as InvoicesCard | null, report: null as MonthReport | null, message: null as CompanyMessage | null, problem: "" };
  try {
    const response = await fetch("/api/agent/chat", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text, last }), signal });
    if (!response.ok || !response.body) return { ...answer, problem: ((await response.json().catch(() => null)) as { error?: string } | null)?.error ?? broken() };
    let rest = "";
    const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
    for (let read = await reader.read(); !read.done; read = await reader.read()) {
      const events = (rest + read.value).split("\n\n");
      rest = events.pop()!;
      for (const event of events) {
        if (!event.startsWith("data: {")) continue;
        const chunk = JSON.parse(event.slice("data: ".length)) as Chunk;
        if (chunk.type === "data-status") onStatus(chunk.data.text);
        else if (chunk.type === "data-invoices") answer.card = chunk.data;
        else if (chunk.type === "data-monthReport") answer.report = chunk.data;
        else if (chunk.type === "data-companyMessage") answer.message = chunk.data;
        else if (chunk.type === "text-delta") answer.text += chunk.delta;
        else if (chunk.type === "error") answer.problem = chunk.errorText;
      }
    }
    if (!answer.text && !answer.problem) answer.problem = broken();
  } catch {
    answer.problem = broken();
  }
  return answer;
}
