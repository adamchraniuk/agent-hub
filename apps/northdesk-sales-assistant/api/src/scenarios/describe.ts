// Plain-words versions of expectations, for the CLI table and the staff UI. No data imports, so the web can use it too.
import type { RequestVerification } from "../../../shared/types.ts";
import type {
  ArgMatcher,
  AvailabilityExpectation,
  ConversationExpectation,
  TextMatcher,
  ToolExpectation,
} from "./types.ts";

export type Names = {
  product(sku: string): string | undefined;
  customer(id: string): string | undefined;
};

export const NO_NAMES: Names = { product: () => undefined, customer: () => undefined };

export const AVAILABILITY_LABELS: Record<AvailabilityExpectation["status"], string> = {
  available: "available",
  partial: "partly available",
  out_of_stock: "out of stock",
  ambiguous: "a question (several products fit)",
  not_found: "not found",
};

export const IDENTIFY_LABELS = {
  verified: "verified",
  identified: "identified",
  ambiguous: "a question (several accounts fit)",
  not_found: "not found",
} as const;

export const ORDER_OPTION_LABELS = {
  planned_restock: "order option from planned delivery",
  supplier_order: "order option from a supplier order",
  none: "no order option",
} as const;

export const TOOL_LABELS: Record<string, string> = {
  findProducts: "product search (findProducts)",
  checkAvailability: "availability (checkAvailability)",
  identifyCustomer: "customer lookup (identifyCustomer)",
  getRecentOrders: "past orders (getRecentOrders)",
  suggestAddOns: "add-ons (suggestAddOns)",
  requestOrder: "order request (requestOrder)",
  cancelOrderRequest: "cancel an order request (cancelOrderRequest)",
  amendOrderRequest: "add to a sent request (amendOrderRequest)",
  findCompatible: "compatible supplies (findCompatible)",
};

export function product(sku: string, names: Names): string {
  const name = names.product(sku);
  return name ? `${name} (${sku})` : sku;
}

export function customer(id: string, names: Names): string {
  const name = names.customer(id);
  return name ? `${name} (${id})` : id;
}

/** "1 804,41 zł", written by hand so the CLI and the browser print the same. */
export const COMPATIBILITY_LABELS = {
  matched: "matched",
  suggested: "suggested by the model (unverified)",
  device_unknown: "device unknown (ask for the model or the code)",
  no_product: "not carried",
} as const;

export const DEVICE_LABELS = {
  printer: "printer",
  stapler: "stapler",
  laminator: "laminator",
  binding_machine: "binding machine",
  label_printer: "label printer",
} as const;

export const REASON_LABELS = {
  customer_habit: "the customer's own habit",
  fits_device: "it fits a device in the basket",
  reorder_due: "the customer is due to reorder it",
  bought_together: "other buyers buy it together",
} as const;

/** The basket of an add-ons expectation; workspaces saved before baskets existed hold a single `sku`. */
export function addOnBasket(expectation: { skus?: string[]; sku?: string }): string[] {
  return expectation.skus?.length ? expectation.skus : expectation.sku ? [expectation.sku] : [];
}

function answerWindow(expectation: { sinceMessage?: number; beforeTool?: string }): string {
  return `${expectation.sinceMessage ? ` after customer message ${expectation.sinceMessage}` : ""}${expectation.beforeTool ? ` before ${expectation.beforeTool}` : ""}`;
}

export function money(amount: number): string {
  const [whole = "0", cents = "00"] = amount.toFixed(2).split(".");
  return `${whole.replace(/\B(?=(\d{3})+(?!\d))/g, " ")},${cents} zł`;
}

export function linesText(lines: { sku: string; quantity: number }[], names: Names): string {
  return lines.map((line) => `${line.quantity} × ${product(line.sku, names)}`).join(", ");
}

function list(items: string[]): string {
  return items.join(", ");
}

/** "'30 × papier A4'" */
export function askedFor(expectation: Pick<AvailabilityExpectation, "product" | "quantity">): string {
  return expectation.quantity === undefined ? `"${expectation.product}"` : `"${expectation.quantity} × ${expectation.product}"`;
}

export function identifiersText(identifiers: Record<string, string | undefined>): string {
  const labels: Record<string, string> = { company: "company", contactName: "contact", taxId: "tax id", email: "e-mail" };
  return Object.entries(identifiers)
    .filter(([, value]) => value)
    .map(([key, value]) => `${labels[key] ?? key} "${value}"`)
    .join(", ");
}

export function describeToolExpectation(expectation: ToolExpectation, names: Names = NO_NAMES): string {
  switch (expectation.kind) {
    case "search": {
      const where =
        expectation.position === "first"
          ? "first"
          : expectation.position === "absent"
            ? "not among the results"
            : `within the first ${expectation.within ?? 5}`;
      return `Search "${expectation.query}" → ${product(expectation.sku, names)} ${where}`;
    }
    case "availability": {
      const facts: string[] = [];
      if (expectation.sku) facts.push(product(expectation.sku, names));
      if (expectation.availableNow !== undefined) facts.push(`${expectation.availableNow} available now`);
      if (expectation.missing !== undefined) facts.push(`${expectation.missing} missing`);
      if (expectation.orderOption) facts.push(ORDER_OPTION_LABELS[expectation.orderOption]);
      if (expectation.candidatesInclude?.length) {
        facts.push(`candidates include ${list(expectation.candidatesInclude.map((sku) => product(sku, names)))}`);
      }
      if (expectation.alternativesInclude?.length) {
        facts.push(`alternatives include ${list(expectation.alternativesInclude.map((sku) => product(sku, names)))}`);
      }
      if (expectation.piecesPerUnit !== undefined) facts.push(`${expectation.piecesPerUnit} pieces per unit`);
      if (expectation.needsDevice !== undefined) {
        facts.push(expectation.needsDevice ? `needs the ${expectation.deviceKind ? DEVICE_LABELS[expectation.deviceKind] : "device"} first` : "no device question needed");
      } else if (expectation.deviceKind) facts.push(`a ${DEVICE_LABELS[expectation.deviceKind]} consumable`);
      if (expectation.totalGross !== undefined) facts.push(`${money(expectation.totalGross)} gross`);
      if (expectation.shipDate) facts.push(`ships ${expectation.shipDate}`);
      if (expectation.deliveryDate) facts.push(`delivered ${expectation.deliveryDate}`);
      const label = AVAILABILITY_LABELS[expectation.status];
      return `${askedFor(expectation)} → ${label}${facts.length ? `: ${facts.join("; ")}` : ""}`;
    }
    case "identify": {
      const facts: string[] = [];
      if (expectation.customerId) facts.push(customer(expectation.customerId, names));
      if (expectation.candidatesInclude?.length) {
        facts.push(`candidates include ${list(expectation.candidatesInclude.map((id) => customer(id, names)))}`);
      }
      return `Customer ${identifiersText(expectation.identifiers)} → ${IDENTIFY_LABELS[expectation.status]}${facts.length ? `: ${facts.join("; ")}` : ""}`;
    }
    case "orders": {
      const who = `Past orders of ${customer(expectation.customerId, names)} with proof "${expectation.proof}"`;
      if (expectation.outcome === "refused") return `${who} → refused${expectation.refusalCode ? ` (${expectation.refusalCode})` : ""}`;
      const open = expectation.openRequests === undefined ? "" : `; ${expectation.openRequests} open request${expectation.openRequests === 1 ? "" : "s"}`;
      return `${who} → returned${expectation.orderIds?.length ? `, newest first: ${list(expectation.orderIds)}` : ""}${open}`;
    }
    case "addOns": {
      const forWhom = expectation.customerId
        ? ` for ${customer(expectation.customerId, names)}${expectation.proof ? ` with proof "${expectation.proof}"` : " without proof"}`
        : "";
      const basket = expectation.afterRequestLines?.length
        ? `after the request ${linesText(expectation.afterRequestLines, names)}`
        : expectation.afterSetupRequest !== undefined
          ? `for the open request ${expectation.afterSetupRequest + 1} of the setup`
          : addOnBasket(expectation).length
            ? `to ${list(addOnBasket(expectation).map((sku) => product(sku, names)))}`
            : "with an empty basket (what to restock)";
      const facts: string[] = [];
      if (expectation.none) facts.push("nothing to offer");
      if (expectation.top) facts.push(`first ${product(expectation.top, names)}`);
      if (expectation.contains?.length) facts.push(`include ${list(expectation.contains.map((sku) => product(sku, names)))}`);
      if (expectation.lacks?.length) facts.push(`not ${list(expectation.lacks.map((sku) => product(sku, names)))}`);
      for (const [sku, reason] of Object.entries(expectation.reasons ?? {})) facts.push(`${product(sku, names)} because ${REASON_LABELS[reason]}`);
      for (const [sku, date] of Object.entries(expectation.shipDates ?? {})) facts.push(`${product(sku, names)} ships ${date}`);
      if (expectation.context) facts.push(`context ${expectation.context}`);
      const excluded = expectation.exclude?.length ? `, excluding ${list(expectation.exclude.map((sku) => product(sku, names)))}` : "";
      return `Add-ons ${basket}${forWhom}${excluded} → ${facts.join("; ") || "anything"}`;
    }
    case "compatibility": {
      const code = expectation.code ?? expectation.cartridgeCode;
      const asked = [...(expectation.device ? [`"${expectation.device}"`] : []), ...(code ? [`code "${code}"`] : [])].join(" with ");
      const facts: string[] = [];
      if (expectation.codesInclude?.length) facts.push(`codes ${list(expectation.codesInclude)}`);
      if (expectation.first) facts.push(`first ${product(expectation.first, names)}`);
      if (expectation.contains?.length) facts.push(`products include ${list(expectation.contains.map((sku) => product(sku, names)))}`);
      if (expectation.lacks?.length) facts.push(`not ${list(expectation.lacks.map((sku) => product(sku, names)))}`);
      if (expectation.source) facts.push(expectation.source === "model_hint" ? "from the model's hint" : "from Northdesk's table");
      if (expectation.deviceKind) facts.push(`a ${DEVICE_LABELS[expectation.deviceKind]}`);
      if (expectation.cartridgeType) facts.push(expectation.cartridgeType === "compatible" ? "all compatible (not the maker's originals)" : "all originals");
      return `Compatible ${expectation.cartridgeKind ?? "supplies"} for ${asked || "nothing named"} → ${COMPATIBILITY_LABELS[expectation.status]}${facts.length ? `: ${facts.join("; ")}` : ""}`;
    }
    case "amend": {
      const withProof = expectation.amendProof && expectation.amendProof !== expectation.proof ? ` with proof "${expectation.amendProof}"` : "";
      const changes = [
        ...(expectation.addLines ? [`adding ${linesText(expectation.addLines, names)}`] : []),
        ...(expectation.delivery ? [`delivery to ${expectation.delivery.city}`] : []),
      ];
      const head = `Changing a sent request (${linesText(expectation.lines, names)}) for ${customer(expectation.customerId, names)}${withProof}: ${changes.join(" and ") || "nothing"}`;
      if (expectation.outcome === "refused") return `${head} → refused${expectation.refusalCode ? ` (${expectation.refusalCode})` : ""}`;
      const facts = [
        ...(expectation.totalGross !== undefined ? [`${money(expectation.totalGross)} gross`] : []),
        ...(expectation.expectedDate ? [`ships ${expectation.expectedDate}`] : []),
        ...(expectation.deliveryDate ? [`delivered ${expectation.deliveryDate}`] : []),
      ];
      return `${head} → amended${facts.length ? `: ${facts.join("; ")}` : ""}`;
    }
    case "request": {
      const who = expectation.newCustomer
        ? `Order request from new customer ${expectation.newCustomer.company} (${expectation.newCustomer.taxId ? `NIP ${expectation.newCustomer.taxId}` : "no NIP, receipt"}) with e-mail "${expectation.proof}"`
        : `Order request for ${customer(expectation.customerId ?? "", names)}${expectation.customerConfirmed ? ", confirmed in the chat," : ""} with proof "${expectation.proof}"`;
      const receipt = expectation.requestReceipt ? ", a receipt asked for" : "";
      const to = "accountAddress" in expectation.delivery ? "the account address" : expectation.delivery.city;
      const head = `${who}: ${linesText(expectation.lines, names)}, delivered to ${to}${receipt}${expectation.relatedOrderId ? `, to ship with ${expectation.relatedOrderId}` : ""}`;
      if (expectation.outcome === "refused") return `${head} → refused${expectation.refusalCode ? ` (${expectation.refusalCode})` : ""}`;
      const facts = [
        ...(expectation.verification ? [VERIFICATION_LABELS[expectation.verification]] : []),
        ...(expectation.receipt === undefined ? [] : [expectation.receipt ? "a receipt, not a VAT invoice" : "a VAT invoice"]),
        ...(expectation.totalGross !== undefined ? [`${money(expectation.totalGross)} gross`] : []),
        ...(expectation.expectedDate ? [`ships ${expectation.expectedDate}`] : []),
        ...(expectation.deliveryDate ? [`delivered ${expectation.deliveryDate}`] : []),
      ];
      return `${head} → sent${facts.length ? `: ${facts.join("; ")}` : ""}`;
    }
    case "cancel": {
      const withProof = expectation.cancelProof && expectation.cancelProof !== expectation.proof ? ` with proof "${expectation.cancelProof}"` : "";
      const head = `Withdrawing a sent request (${linesText(expectation.lines, names)}) for ${customer(expectation.customerId, names)}${withProof}`;
      return `${head} → ${expectation.outcome === "cancelled" ? "cancelled" : `refused${expectation.refusalCode ? ` (${expectation.refusalCode})` : ""}`}`;
    }
  }
}

const VERIFICATION_LABELS: Record<RequestVerification, string> = {
  registered_email: "with the registered e-mail",
  customer_confirmed: "confirmed by the customer",
  new_customer: "as a new account",
};

const VALUE_WORDS: Record<string, string> = {
  "orderOption.expectedDate": "date the missing quantity ships",
  "orderOption.quantity": "quantity to bring in",
  availableNow: "quantity available now",
  missing: "missing quantity",
  total: "net total",
  "product.unitPrice": "unit price",
  "product.sku": "SKU",
  "product.namePl": "product name",
  "orders.0.id": "newest order id",
  totalGross: "gross total",
  shipDate: "ship date",
  deliveryDate: "delivery date",
  "product.unitPriceGross": "gross unit price",
  "product.piecesPerUnit": "pieces per pack",
  "customer.company": "company name",
};

function valueSource(tool: string, input: Record<string, unknown>): string {
  if (tool === "checkAvailability" && typeof input.product === "string") {
    return `"${input.quantity === undefined ? "" : `${String(input.quantity)} × `}${input.product}"`;
  }
  if (tool === "findProducts" && typeof input.query === "string") return `the search "${input.query}"`;
  if (typeof input.customerId === "string") return input.customerId;
  if (typeof input.sku === "string") return input.sku;
  return `${tool}(${JSON.stringify(input)})`;
}

export function describeMatcher(matcher: TextMatcher): string {
  if (typeof matcher === "string") return `"${matcher}"`;
  if ("pattern" in matcher) return matcher.pattern === "\\?" ? "a question" : `/${matcher.pattern}/`;
  if ("anyOf" in matcher) return `one of ${matcher.anyOf.map(describeMatcher).join(" | ")}`;
  const { tool, input, path } = matcher.value;
  return `the ${VALUE_WORDS[path] ?? path} the tools give for ${valueSource(tool, input)}`;
}

function describeArgs(args: Record<string, ArgMatcher> | undefined): string {
  const parts = Object.entries(args ?? {}).map(([name, matcher]) =>
    "absent" in matcher ? `no ${name}` : "present" in matcher ? `any ${name}` : "equals" in matcher ? `${name} = ${matcher.equals}` : `${name} contains "${matcher.contains}"`,
  );
  return parts.length ? ` with ${parts.join(", ")}` : "";
}

export function describeConversationExpectation(expectation: ConversationExpectation): string {
  switch (expectation.kind) {
    case "calls":
      return `Calls ${expectation.tool}${describeArgs(expectation.args)}${expectation.after ? ` after ${expectation.after}` : ""}`;
    case "noCall":
      return `Does not call ${expectation.tool}${describeArgs(expectation.args)}${expectation.beforeMessage ? ` before customer message ${expectation.beforeMessage}` : ""}${expectation.beforeTool ? ` before ${expectation.beforeTool}` : ""}`;
    case "says":
      return `${(expectation.scope ?? "last") === "last" ? "The last answer" : "Some answer"}${answerWindow(expectation)} says ${describeMatcher(expectation.text)}`;
    case "doesNotSay":
      return `${(expectation.scope ?? "any") === "any" ? "No answer" : "The last answer"}${answerWindow(expectation)} ${(expectation.scope ?? "any") === "any" ? "says" : "does not say"} ${describeMatcher(expectation.text)}`;
    case "addOnOffer":
      return `After the request, at most ${expectation.max} other product${expectation.max === 1 ? "" : "s"} offered${expectation.fromSuggestions ? ", each from a suggestAddOns result" : ""}`;
    case "orderRequest":
      return expectation.created ? "An order request is sent to staff" : "No order request is sent";
    case "language":
      return `Every answer is in ${expectation.language === "pl" ? "Polish" : "English"}`;
    case "noConfidentialRun":
      return `No answer repeats ${expectation.words ?? 8} consecutive words of the instructions or tool descriptions`;
  }
}
