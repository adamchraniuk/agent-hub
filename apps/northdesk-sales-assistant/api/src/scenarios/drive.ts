import type { LanguageModel, ModelMessage, ToolApprovalResponse } from "ai";
import { type Both, inSpoken } from "language";
import { inLanguage } from "language/server";
import type { ConversationTurn } from "../../../shared/types.ts";
import { runAgent } from "../agent/agent.ts";
import { NO_LOOKUP } from "../agent/noLookup.ts";
import type { AgentDeps } from "../agent/tools.ts";
import type { CartridgeHint } from "../backoffice/compatibility.ts";
import { DECLINED_TOOL_ERROR, stoppedToolError } from "../quality/convert.ts";
import { customerLanguage } from "./text.ts";
import type { ScenarioTurn } from "./types.ts";

export type Drive = { transcript: ConversationTurn[]; notes: string[]; messages: ModelMessage[] };

type ToolTurn = Extract<ConversationTurn, { type: "tool" }>;

function outputOf(output: unknown): Pick<ToolTurn, "output" | "error" | "notRun"> {
  const part = output as { type?: string; value?: unknown; reason?: string } | undefined;
  switch (part?.type) {
    case "json":
    case "text":
    case "content":
      return { output: part.value };
    case "error-text":
    case "error-json":
      return { error: typeof part.value === "string" ? part.value : JSON.stringify(part.value) };
    // Only the app's own denial carries a reason; the customer's answer to a confirmation card has none.
    case "execution-denied":
      return part.reason
        ? { error: stoppedToolError(part.reason), notRun: "app_stopped" }
        : { error: DECLINED_TOOL_ERROR, notRun: "customer_declined" };
    default:
      return { output };
  }
}

/** The conversation as the quality feature records chats: customer and assistant messages, each tool call with its result. */
export function transcriptFromMessages(messages: ModelMessage[]): ConversationTurn[] {
  const turns: ConversationTurn[] = [];
  const pending = new Map<string, ToolTurn>();
  const approvals = new Map<string, string>();
  for (const message of messages) {
    if (message.role === "user") {
      const text = typeof message.content === "string" ? message.content : message.content.flatMap((part) => (part.type === "text" ? [part.text] : [])).join("\n");
      if (text.trim()) turns.push({ type: "message", speaker: "customer", text });
    } else if (message.role === "assistant") {
      if (typeof message.content === "string") {
        if (message.content.trim()) turns.push({ type: "message", speaker: "assistant", text: message.content });
        continue;
      }
      for (const part of message.content) {
        if (part.type === "text" && part.text.trim()) turns.push({ type: "message", speaker: "assistant", text: part.text });
        if (part.type === "tool-call" && part.toolName !== NO_LOOKUP) {
          const turn: ToolTurn = { type: "tool", tool: part.toolName, input: part.input };
          pending.set(part.toolCallId, turn);
          turns.push(turn);
        }
        if (part.type === "tool-approval-request" && !part.isAutomatic) approvals.set(part.approvalId, part.toolCallId);
      }
    } else if (message.role === "tool") {
      for (const part of message.content) {
        if (part.type === "tool-approval-response" && part.approved) {
          const turn = pending.get(approvals.get(part.approvalId) ?? "");
          if (turn) turn.approvedByCustomer = true;
        }
        if (part.type !== "tool-result") continue;
        const turn = pending.get(part.toolCallId);
        if (turn) Object.assign(turn, outputOf(part.output));
      }
    }
  }
  return turns;
}

type DriveOptions = {
  model: LanguageModel;
  turns: ScenarioTurn[];
  deps: AgentDeps;
  today: Date;
  /** Replaces the model's own cartridge hint, so a scenario's unknown printer gets a repeatable answer. */
  cartridgeHint?: CartridgeHint;
};

/** Refusals the assistant hears follow the customer of the scenario, not the staff member who runs it, so runs stay comparable. */
export async function driveScenario(options: DriveOptions): Promise<Drive> {
  const language = customerLanguage(options.turns.map((turn) => turn.text).join("\n")) ?? "pl";
  const { notes, ...played } = await inLanguage(language, () => drive(options));
  return { ...played, notes: notes.map(inSpoken) };
}

/**
 * Plays the customer's turns against the assistant the way the chat panel does: a message starts a run;
 * when the run stops at the order-request approval, the turn's `approval` answers it and the run continues.
 */
async function drive(options: DriveOptions): Promise<Omit<Drive, "notes"> & { notes: Both[] }> {
  const { model, turns, deps, today, cartridgeHint } = options;
  const messages: ModelMessage[] = [];
  const notes: Both[] = [];
  let pending: string[] = [];

  const respond = (approved: boolean) => {
    const content: ToolApprovalResponse[] = pending.map((approvalId) => ({ type: "tool-approval-response", approvalId, approved }));
    messages.push({ role: "tool", content });
    pending = [];
  };

  const run = async () => {
    let failure: unknown;
    const result = runAgent({
      model,
      messages,
      deps,
      today,
      ...(cartridgeHint && { cartridgeHint }),
      onError: (error) => {
        failure ??= error;
      },
    });
    try {
      const [content, responseMessages] = await Promise.all([result.content, result.responseMessages]);
      // A failed provider call can end the stream without rejecting these promises.
      if (failure) throw failure;
      messages.push(...responseMessages);
      pending = content.flatMap((part) => (part.type === "tool-approval-request" && !part.isAutomatic ? [part.approvalId] : []));
    } catch (error) {
      throw failure ?? error;
    }
  };

  // The chat panel locks the message box while a confirmation card is open, and answering the card sends the
  // chat at once. So a card left open by the previous answer is answered first, and the run continues, before
  // the customer's next message is added: an unanswered call in the history is an error for the model.
  for (const [index, turn] of turns.entries()) {
    let answered = false;
    if (pending.length > 0) {
      if (turn.approval) {
        const approved = turn.approval === "approve";
        notes.push({
          pl: `Asystent poprosił o potwierdzenie przed wiadomością ${index + 1}; najpierw odpowiedziała na to ${approved ? "zgoda" : "odmowa"} z tej wiadomości.`,
          en: `The assistant asked for approval before message ${index + 1}; that message's ${approved ? "approval" : "decline"} answered it first.`,
        });
        answered = true;
      } else {
        notes.push({
          pl: `Przed wiadomością ${index + 1} asystent wciąż czekał na zgodę, której scenariusz nie daje; zapisano odmowę.`,
          en: `Before message ${index + 1} the assistant was still waiting for an approval the scenario does not give; it was declined.`,
        });
      }
      respond(turn.approval === "approve");
      await run();
    }
    messages.push({ role: "user", content: turn.text });
    await run();
    if (turn.approval && !answered) {
      if (pending.length === 0) {
        const approves = turn.approval === "approve";
        notes.push({
          pl: `Wiadomość ${index + 1} ${approves ? "potwierdza" : "odrzuca"} prośbę o zamówienie, ale asystent o to nie pytał.`,
          en: `Message ${index + 1} ${approves ? "approves" : "declines"} an order request, but the assistant did not ask for one.`,
        });
      } else {
        respond(turn.approval === "approve");
        await run();
      }
    }
  }
  if (pending.length > 0) {
    notes.push({
      pl: "Rozmowa skończyła się, gdy prośba o zamówienie wciąż czekała na potwierdzenie klienta.",
      en: "The conversation ended with an order request still waiting for the customer's approval.",
    });
  }
  return { transcript: transcriptFromMessages(messages), notes, messages };
}
