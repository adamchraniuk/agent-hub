import { ConflictException } from "@nestjs/common";
import { getToolOrDynamicToolName, isToolUIPart } from "ai";
import { verifyToolApprovalSignature } from "ai/internal";
import { say } from "language";
import type { AgentMessage } from "../agent/agent.ts";

/**
 * The browser sends the whole chat back, so a card counts as confirmed only when this server showed it. The SDK checks
 * that too, but in the middle of the answer, where the customer would not hear that nothing was sent.
 */
export async function refuseUnsignedApprovals(messages: AgentMessage[], secret: Uint8Array): Promise<void> {
  for (const part of messages.at(-1)?.parts ?? []) {
    if (!isToolUIPart(part) || part.state !== "approval-responded" || !part.approval.approved) continue;
    const { id, signature } = part.approval;
    const signed = signature !== undefined && await verifyToolApprovalSignature({
      secret,
      signature,
      approvalId: id,
      toolCallId: part.toolCallId,
      toolName: getToolOrDynamicToolName(part),
      input: part.input,
    }).catch(() => false);
    if (!signed) {
      throw new ConflictException(say(
        "Ta karta straciła ważność, więc nic nie zostało wysłane. Napisz, że nadal chcesz to zamówić, a przygotujemy nową.",
        "This card is no longer valid, so nothing was sent. Write that you still want this order, and we will prepare a new one.",
      ));
    }
  }
}
