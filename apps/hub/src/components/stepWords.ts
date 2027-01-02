import type { Both, Say } from "language";
import type { AgentTools } from "@/lib/agents/vendor/northdesk/types";

const TOOLS: Record<Exclude<keyof AgentTools, "noLookup">, Both> = {
  findProducts: { pl: "Agent szuka produktów", en: "The agent looks for products" },
  findCompatible: { pl: "Agent dobiera produkt do urządzenia", en: "The agent looks for what fits the device" },
  checkAvailability: { pl: "Agent sprawdza dostępność", en: "The agent checks the availability" },
  identifyCustomer: { pl: "Agent sprawdza konto klienta", en: "The agent checks the customer's account" },
  getRecentOrders: { pl: "Agent czyta ostatnie zamówienia", en: "The agent reads the recent orders" },
  suggestAddOns: { pl: "Agent szuka propozycji do zamówienia", en: "The agent looks for suggestions for the order" },
  requestOrder: { pl: "Agent obsługuje zamówienie", en: "The agent handles the order" },
  amendOrderRequest: { pl: "Agent obsługuje zmianę zamówienia", en: "The agent handles a change of the order" },
  cancelOrderRequest: { pl: "Agent obsługuje wycofanie zamówienia", en: "The agent handles the withdrawal of the order" },
};

/** An agent can send the name of its tool as the title of a step, and saved runs hold such names too. */
export const isRawName = (title: string) => /^[a-z][\w.-]*$/.test(title);

export function stepTitle(title: string, say: Say): string {
  if (!isRawName(title)) return title;
  const words = Object.hasOwn(TOOLS, title) ? TOOLS[title as keyof typeof TOOLS] : undefined;
  return words ? say(words.pl, words.en) : say("Agent używa narzędzia", "The agent uses a tool");
}
