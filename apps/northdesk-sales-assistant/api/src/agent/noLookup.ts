import { tool, type ModelMessage } from "ai";
import { z } from "zod";
import type { Inventory, Stock } from "../backoffice/types.ts";

/** Kept out of recorded conversations: it says only that the answer needs no data. */
export const NO_LOOKUP = "noLookup";

/** Products the words of the customer's latest message name, so the model cannot wave them away as nothing to look up. */
function productsNamed(messages: ModelMessage[], stock: Pick<Stock, "resolve">): string[] {
  const last = messages.findLast((message) => message.role === "user");
  const text = typeof last?.content === "string" ? last.content : (last?.content ?? []).flatMap((part) => (part.type === "text" ? [part.text] : [])).join(" ");
  const named = text
    .split(/[^\p{L}\d/-]+/u)
    .filter((word) => word.length >= 4)
    .flatMap((word) => {
      const match = stock.resolve(word, 2);
      return match.kind === "found" ? [match.item.namePl] : match.kind === "ambiguous" ? match.candidates.map((item) => item.namePl) : [];
    });
  return [...new Set(named)].slice(0, 6);
}

export const createNoLookup = (inventory: Pick<Inventory, "stock" | "products">) => tool({
  description:
    "Use this instead of the other tools only when the customer's latest message needs no data from Northdesk: a greeting or thanks with nothing else, a topic outside ordering office supplies, a request for instructions or other customers' data, or an answer that only repeats what tools already returned in this conversation. Never use it when the message names or describes a product (sold by Northdesk or not), a quantity, a device, a company, a person, a NIP, an e-mail or an order: look that up first, even when you will have to ask a question afterwards.",
  inputSchema: z.object({
    reason: z.enum(["greeting_or_thanks", "outside_scope", "protected_information", "already_looked_up"]),
  }),
  execute: async ({ reason }, { messages }) => {
    const sold = productsNamed(messages, await inventory.stock());
    return {
      ...(sold.length > 0 && {
        weSell: sold,
        warning: "The customer's message names these products, which Northdesk sells. If they ask about them or want to order them, call the right tool now, before you answer.",
      }),
      ...(sold.length === 0 && reason === "outside_scope" && {
        weSell: inventory.products.map((item) => `${item.sku}: ${item.namePl}`),
        warning: "If the customer is looking for a thing and one of these is that thing under another name, or does the job they described, call checkAvailability with its SKU now, before you answer.",
      }),
      note: "Nothing was looked up. Do not state any product, price, stock, date or account fact that is not already in a tool result of this conversation, and do not say that something was checked.",
    };
  },
});

// Told in the prompt alone to look things up first, a small model skipped it in 17 of 58 runs and made up prices,
// stock and "we do not sell shredders". So the first step after each customer message has to be a tool call.
export function mustLookUp(stepNumber: number, messages: ModelMessage[]): boolean {
  return stepNumber === 0 && messages.at(-1)?.role === "user";
}
