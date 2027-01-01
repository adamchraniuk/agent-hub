import type { AddOnSuggestion, AgentTools, CatalogueItem, ChatOrderRequest, Product } from "../../../shared/types.ts";

import { isoDay } from "../backoffice/availability.ts";

// The model repeats to the customer whatever numbers it sees, so it gets stock counts only where a customer
// may hear them: how much is left when that is less than they asked for. The app and Quality keep the full output.
function withoutCounts({ available, restock, ...product }: CatalogueItem) {
  return { ...product, inStock: available > 0, ...(restock && { restockShipsFrom: restock.date }) };
}

function json(value: unknown) {
  return { type: "json" as const, value: JSON.parse(JSON.stringify(value)) };
}

const NEXT_STEP =
  "No totals or dates here. Before you say when any of these can be supplied, or give a total, call checkAvailability for it, with the quantity when the customer gave one.";
const NO_QUANTITY =
  "Checked without a quantity, so there is no total and no date. If the customer gave a quantity, call checkAvailability again with it before answering; otherwise ask how many.";

const NOT_MATCHED =
  "The search did not recognise these words. weSell is everything Northdesk sells. If exactly one of these is the thing the customer named, by another name, or does the job they described, call checkAvailability with its SKU; if several are, ask which. A related product is not the same thing: soap, chairs or coffee have no match here. If nothing is it, say we do not sell it and name the kinds we do sell.";

export function everythingSold(catalogue: Product[]) {
  return { weSell: catalogue.map((item) => `${item.sku}: ${item.namePl}`), note: NOT_MATCHED };
}

const OTHER_VARIANT =
  "We sell this kind of product, but not the variant asked for. Name each candidate with what sets it apart (format, size, colour) and end with a question whether one of them will do. Do not list the other kinds we sell.";
const OTHER_SIZE =
  "We do not sell this size, and staples, pouches and combs of another size do not fit. Say so and offer nothing instead.";
const SIZE_CODE = /\b\d{1,2}\/\d{1,2}\b/;

/** Adapts one of the functions below to a tool's `toModelOutput`. */
export function forModel<Output>(reduce: (output: Output) => ReturnType<typeof json>) {
  return ({ output }: { output: Output }) => reduce(output);
}

type ForModel<Name extends keyof AgentTools> = (output: AgentTools[Name]["output"]) => ReturnType<typeof json>;

export function findProductsForModel(output: AgentTools["findProducts"]["output"], catalogue: Product[]) {
  return json({
    matches: output.matches.map(withoutCounts),
    ...(output.matches.length > 0 ? { note: NEXT_STEP } : everythingSold(catalogue)),
  });
}

export function checkAvailabilityForModel(output: AgentTools["checkAvailability"]["output"], catalogue: Product[], asked: string) {
  const { product, availableNow, alternatives, candidates, ...rest } = output;
  return json({
    ...rest,
    ...(product && { product: withoutCounts(product) }),
    ...(availableNow !== undefined && output.status !== "available" && { availableNow }),
    ...(alternatives && { alternatives: alternatives.map(withoutCounts) }),
    ...(candidates && { candidates: candidates.map(withoutCounts) }),
    ...(product && output.requestedQuantity === undefined && { note: NO_QUANTITY }),
    ...(output.status === "not_found" && !output.needsDevice && (candidates?.length ? { note: OTHER_VARIANT } : SIZE_CODE.test(asked) ? { note: OTHER_SIZE } : everythingSold(catalogue))),
  });
}

export function findCompatibleForModel(output: AgentTools["findCompatible"]["output"], catalogue: Product[]) {
  const sheets = catalogue.filter((item) => !item.fitsDevice && /^etykiet/i.test(item.namePl)).map((item) => item.namePl);
  return json({
    ...output,
    ...("products" in output && output.products && { products: output.products.map(withoutCounts) }),
    ...(output.status === "device_unknown" && output.deviceKind === "printer" && {
      note: "There is no universal cartridge: each fits certain printer models, so a brand alone is not enough. Say that when they asked for a universal one or gave only a brand, and ask for the model or the code on the current cartridge. But if they said they can do without it (\"jeśli nie ma, to trudno\"), do not ask again: say in one sentence that you leave it out, and go on with the rest of the order in this same answer.",
    }),
    ...(output.codeOfAnotherDevice && {
      warning: `Our table does not list ${output.codeOfAnotherDevice} for ${output.device}, so this result is about the device. Say that the code and the device do not match, and ask which of the two is right before you order anything.`,
    }),
    ...(output.status === "no_product" && {
      note:
        output.deviceKind === "label_printer"
          ? `We sell no label rolls for any label printer, so do not ask for the model. Your answer has to say both things: that we have no rolls, and that the labels we do sell come on A4 sheets for an ordinary office printer, which are not a replacement for rolls: ${sheets.join("; ")}.`
          : "Answer now, without another search: say we do not carry it, naming the codes in notCarried, and offer nothing else.",
    }),
  });
}

/** For the model, when the customer's request is not sent because it would be the second one. */
export const alreadyOpenNote = ({ id, createdAt }: Pick<ChatOrderRequest, "id" | "createdAt">) =>
  `the same request, ${id}, has been open since ${isoDay(new Date(createdAt))}. Tell the customer that it is already with us, since when, and that nothing new was sent, and ask whether they want a second one just like it. Only after they say yes, call requestOrder again with the same details and secondRequest: true. Offer no add-ons in this answer.`;

export const requestOrderForModel: ForModel<"requestOrder"> = (output) =>
  json({
    ...output,
    note: output.alreadyOpen ? `Nothing was sent: ${alreadyOpenNote(output.request)}` : [
      `Sent, but do not write to the customer yet: first call suggestAddOns with ${JSON.stringify({ skus: output.request.lines.map((line) => line.sku), customerId: output.request.customer.id, proof: output.request.contact?.email, afterRequestId: output.request.id })}, plus exclude for what was already offered or declined. Then confirm the request and offer what it returns, in one answer.`,
      ...(output.request.relatedOrderId
        ? [
            `This is a separate request ("osobna prośba"), not a change to ${output.request.relatedOrderId}, which cannot be changed: say so, and that staff decide whether both ship together. If the customer then agrees or wants it shipped separately, nothing more has to be sent or cancelled.`,
          ]
        : []),
    ].join(" "),
  });

// Told only that the strongest comes first, the model passed over staples that ship later for paper clips in stock.
function addOnNote([first]: AgentTools["suggestAddOns"]["output"]["suggestions"]): string {
  if (first?.reason !== "fits_device") {
    return "Strongest first: when you offer something, start with the first one and give its reason, and its shipDate when it has one.";
  }
  const later = first.shipDate ? ` It can ship on ${first.shipDate}: say that date. Shipping later is no reason to leave it out or to offer something else instead.` : "";
  return `Offer ${first.product.namePl} (${first.product.sku}) first: it is what the device in this order uses, so name it and say what it fits.${later} Anything else comes after it.`;
}

// Offered two products side by side, the model gave the other customers' reason as this customer's own habit.
function reasonToGive({ reason, anchorSku, customerBoughtTogether = 0, lastBoughtAt, usualIntervalDays }: AddOnSuggestion, basket: { sku: string; namePl: string }[]) {
  const anchor = basket.find((item) => item.sku === anchorSku)?.namePl ?? "the product in the basket";
  switch (reason) {
    case "customer_habit":
      return `This customer's own habit, with ${anchor}: ${customerBoughtTogether >= 4 ? '"zwykle zamawiają Państwo do tego"' : `"zamawiali Państwo to razem ${customerBoughtTogether} razy"`}.`;
    case "bought_together":
      return `Other customers' habit, not this one's, with ${anchor}: "inni klienci często biorą do tego". Name "inni klienci" in the sentence, and never say or imply that this customer orders it.`;
    case "reorder_due":
      return `This customer last bought it on ${lastBoughtAt} and buys it about every ${usualIntervalDays} days: say both in natural units.`;
    case "fits_device":
      return `It is what ${anchor} uses: "pasuje do tego".`;
  }
}

export const suggestAddOnsForModel: ForModel<"suggestAddOns"> = (output) =>
  json({
    ...output,
    suggestions: output.suggestions.map((item) => ({ ...item, product: withoutCounts(item.product), reasonToGive: reasonToGive(item, output.basket) })),
    ...(output.suggestions.length > 0 && { note: addOnNote(output.suggestions) }),
  });

export const identifyCustomerForModel = (output: AgentTools["identifyCustomer"]["output"], asked: AgentTools["identifyCustomer"]["input"]) =>
  json({
    ...output,
    ...(output.status === "identified" && output.customer && {
      note: `Recognised, not confirmed. If they are ordering, this answer has to ask whether they order for ${output.customer.company} (${output.customer.city}), naming the company and the city, next to whatever else you say or ask. Without their yes no order can be sent for this account.`,
    }),
    ...(output.status === "not_found" && !(asked.company && asked.contactName && asked.taxId) && {
      note: "If the customer also wrote a company name, a full name or a NIP that this call left out, call identifyCustomer again now with everything they gave. Never use a customer id that identifyCustomer did not return.",
    }),
    ...(output.status === "verified" && {
      note: "If they are ordering and gave no delivery address, ask in this answer whether to send it to the company's own address. If they ask what to add or restock (\"domówić\"), call getRecentOrders before suggestAddOns: they may have open requests, and with several you ask which one first.",
    }),
  });

export const getRecentOrdersForModel: ForModel<"getRecentOrders"> = (output) =>
  json({
    ...output,
    note: [
      'A placed order (ORD-…) cannot be changed. Anything added to one goes as a separate request ("osobna prośba"): say that to the customer.',
      ...(output.openRequests.length === 1
        ? [`They have one open request, ${output.openRequests[0]!.id}: when they ask what to add, call suggestAddOns with its SKUs and afterRequestId ${output.openRequests[0]!.id}.`]
        : output.openRequests.length > 1
          ? [`They have several open requests: when they ask what to add, ask which one first. Once they say, call suggestAddOns with that request's SKUs and its id as afterRequestId (${output.openRequests.map((request) => `${request.id}: ${request.lines.map((line) => line.sku).join(", ")}`).join("; ")}).`]
          : []),
    ].join(" "),
  });
