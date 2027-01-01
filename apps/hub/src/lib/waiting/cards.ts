import { say } from "language";
import { money, quantity } from "@/components/northdeskFormat";
import { TOOL_NAMES } from "@/components/northdeskNames";
import { collectKnowledge, lineName, type OrderSummaryData, previewAmendment, previewOrder, previewOrderer, type SalesMessage } from "../agents/vendor/northdesk/salesChat";
import type { HubMessage, WaitingThing } from "../contract";
import { store } from "../store/db";
import { threadOf } from "../stream/thread";

function linesOf({ lines }: Pick<OrderSummaryData, "lines">): string {
  const [first, ...others] = lines;
  if (!first) return "";
  return `${lineName(first)}, ${first.unit || first.unitPl ? quantity(first.quantity, first) : first.quantity}${others.length ? say(` i inne pozycje: ${others.length}`, ` and other lines: ${others.length}`) : ""}`;
}
const amountOf = ({ total, totalGross }: Pick<OrderSummaryData, "total" | "totalGross">) => (totalGross !== undefined ? money(totalGross) : total !== undefined ? say(`${money(total)} netto`, `${money(total)} net`) : "");

type About = Pick<WaitingThing, "title" | "company" | "detail" | "amount">;
function aboutCard(part: SalesMessage["parts"][number], thread: SalesMessage[]): About {
  const knowledge = collectKnowledge(thread);
  if (part.type === "tool-requestOrder" && part.state === "approval-requested") {
    const orderer = previewOrderer(part.input, knowledge);
    const order = previewOrder(part.input, knowledge);
    return { title: say("Zamówienie do potwierdzenia", "An order to confirm"), company: (orderer.kind === "new" ? orderer.company : orderer.customer?.company) ?? "", detail: linesOf(order), amount: amountOf(order) };
  }
  if (part.type === "tool-amendOrderRequest" && part.state === "approval-requested") {
    const change = previewAmendment(part.input, knowledge);
    return { title: say(`Zmiana zamówienia ${change.requestId} do potwierdzenia`, `A change of the order ${change.requestId} to confirm`), company: change.request?.customer.company ?? "", detail: linesOf(change), amount: amountOf(change) };
  }
  const name = TOOL_NAMES[part.type.slice("tool-".length)];
  return { title: name ? `${say(name.pl, name.en)}: ${say("do potwierdzenia", "to confirm")}` : say("Decyzja do podjęcia", "A decision to make"), company: "", detail: "", amount: "" };
}

/** The cards without a decision in the person's conversations. No agent is asked about them. */
export async function ownCards(owner: string): Promise<WaitingThing[]> {
  const found = await store().waiting(owner);
  const talks = new Map(await Promise.all([...new Set(found.map(({ conversation }) => conversation))].map(async (id): Promise<[string, HubMessage[]]> => [id, (await store().conversation(id))?.messages ?? []])));
  return found.flatMap(({ conversation, message: id, at }) => {
    const messages = talks.get(conversation)!;
    const message = messages.find((one) => one.id === id);
    if (!message) return [];
    const thread = threadOf(messages, message.metadata!.agentId as "northdesk", id) as unknown as SalesMessage[];
    return (message as unknown as SalesMessage).parts.flatMap((part): WaitingThing[] => {
      if (!("state" in part) || part.state !== "approval-requested" || part.approval.isAutomatic) return [];
      return [{ id: `${id} ${part.approval.id}`, kind: "order", ...aboutCard(part, thread), action: say("Zobacz i zdecyduj", "See it and decide"), many: 1, since: new Date(at).toISOString(), opens: { conversation } }];
    });
  });
}
