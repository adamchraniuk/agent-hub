/** The agent's answer to a first message without a lookup. The user should not see it. */
export const INTERNAL_TOOLS = new Set(["noLookup"]);

export const TOOL_NAMES: Record<string, string> = {
  findProducts: "Szukanie produktów", findCompatible: "Dobór do urządzenia", checkAvailability: "Dostępność", identifyCustomer: "Konto klienta", getRecentOrders: "Ostatnie zamówienia",
  suggestAddOns: "Propozycje", requestOrder: "Zamówienie", amendOrderRequest: "Zmiana zamówienia", cancelOrderRequest: "Wycofanie zamówienia",
};
