import type { SalesMessage, SalesPart } from "./salesChat.ts";

const UNKNOWN_ORDER =
  "Unknown result: the connection was cut off after the customer confirmed. Nobody knows here whether this reached Northdesk, so say neither that it was sent nor that it was not. Look at the customer's recent orders and open requests to find out, and do not send it again before that.";
const UNFINISHED = "No result: the connection was cut off before this call ended.";

const isTool = (part: SalesPart) => part.type.startsWith("tool-") && "toolCallId" in part;
const isOrder = ({ type }: SalesPart) => type === "tool-requestOrder" || type === "tool-amendOrderRequest";
const isConfirmed = (part: SalesPart) => isOrder(part) && "state" in part && part.state === "approval-responded" && part.approval.approved;

/** The customer confirmed, and no answer came. It counts only when the assistant does not work any more. */
export const isLost = (part: SalesPart): boolean =>
  isConfirmed(part) || (isOrder(part) && "state" in part && part.state === "output-error" && part.errorText === UNKNOWN_ORDER);

/** Another try drops the whole message and prepares the order again, so it is not offered after the customer's decision. */
export const canRetry = (last: SalesMessage | undefined): boolean =>
  last?.role !== "assistant" || !last.parts.some((part) => isTool(part) && (("approval" in part && part.approval?.approved !== undefined && !part.approval.isAutomatic) || (isOrder(part) && "state" in part && part.state === "output-available")));

/** The server refused the confirmation before it started anything, so this order is known not to have been sent. */
export function withRefusal(messages: SalesMessage[], message: string): SalesMessage[] {
  const errorText = `ToolRefusal: ${JSON.stringify({ code: "confirmation_required", message })}`;
  return messages.map((each, index) =>
    index < messages.length - 1 ? each : { ...each, parts: each.parts.map((part) => (isConfirmed(part) ? ({ ...part, state: "output-error", errorText } as SalesPart) : part)) });
}

/** The model refuses a history that holds a call without a result, so each one gets a result that says it is not known. */
export function withResults(messages: SalesMessage[]): SalesMessage[] {
  return messages.map((message) => ({
    ...message,
    parts: message.parts.flatMap((part): SalesPart[] => {
      if (!isTool(part) || !("state" in part)) return [part];
      if (part.state === "input-streaming") return [];
      if (part.state !== "input-available" && !(part.state === "approval-responded" && part.approval.approved)) return [part];
      return [{ ...part, state: "output-error", errorText: isConfirmed(part) ? UNKNOWN_ORDER : UNFINISHED } as SalesPart];
    }),
  }));
}
