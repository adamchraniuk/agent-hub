import type { Both } from "language";

/** The agent's answer to a first message without a lookup. The user should not see it. */
export const INTERNAL_TOOLS = new Set(["noLookup"]);

export const TOOL_NAMES: Record<string, Both> = {
  findProducts: { pl: "Szukanie produktów", en: "Product search" }, findCompatible: { pl: "Dobór do urządzenia", en: "Match for a device" }, checkAvailability: { pl: "Dostępność", en: "Availability" },
  identifyCustomer: { pl: "Konto klienta", en: "Customer account" }, getRecentOrders: { pl: "Ostatnie zamówienia", en: "Recent orders" }, suggestAddOns: { pl: "Propozycje", en: "Suggestions" },
  requestOrder: { pl: "Zamówienie", en: "Order" }, amendOrderRequest: { pl: "Zmiana zamówienia", en: "Change of an order" }, cancelOrderRequest: { pl: "Wycofanie zamówienia", en: "Withdrawal of an order" },
};
