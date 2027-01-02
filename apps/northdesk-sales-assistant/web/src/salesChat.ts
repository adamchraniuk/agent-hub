import type { UIDataTypes, UIMessage } from "ai";
import { say } from "language";
import type {
  AgentTools,
  AvailabilityResult,
  CatalogueItem,
  CustomerRef,
  DeliveryAddress,
  NewCustomer,
  OrderOption,
  ChatOrderRequest,
} from "../../shared/types.ts";

export type SalesMessage = UIMessage<unknown, UIDataTypes, AgentTools>;
export type SalesPart = SalesMessage["parts"][number];

export type SummaryLine = {
  sku: string;
  /** As the catalogue names it in Polish. */
  name: string;
  nameEn?: string;
  unit?: string;
  unitPl?: string;
  piecesPerUnit?: number;
  quantity: number;
  unitPrice?: number;
  fromStock?: number;
  toOrder?: number;
  toOrderSource?: OrderOption["source"];
  /** Set on lines added to a request after it was sent. */
  addedAt?: string;
};

export type OrderSummaryData = {
  customer?: CustomerRef;
  /** An earlier order this request is to ship with. */
  relatedOrderId?: string;
  lines: SummaryLine[];
  /** Absent when a line's price is not known. */
  total?: number;
  totalGross?: number;
  vatRate?: number;
  /** The day everything can ship; absent when it is not known. */
  shipDate?: string;
  /** The day the courier normally delivers; absent when it is not known. */
  deliveryDate?: string;
  allFromStock: boolean;
};

export const lineName = (line: SummaryLine) => say(line.name, line.nameEn ?? line.name);

type Knowledge = {
  catalogue: Map<string, CatalogueItem>;
  checks: Map<string, AvailabilityResult>;
  customers: Map<string, CustomerRef>;
  /** The latest state of each order request seen in the conversation. */
  requests: Map<string, ChatOrderRequest>;
};

function remember(knowledge: Knowledge, items: (CatalogueItem | undefined)[] | undefined) {
  for (const item of items ?? []) if (item?.sku) knowledge.catalogue.set(item.sku, item);
}

export function collectKnowledge(messages: SalesMessage[]): Knowledge {
  const knowledge: Knowledge = {
    catalogue: new Map(),
    checks: new Map(),
    customers: new Map(),
    requests: new Map(),
  };
  for (const message of messages) {
    for (const part of message.parts) {
      if (!("state" in part) || part.state !== "output-available") continue;
      switch (part.type) {
        case "tool-requestOrder":
        case "tool-amendOrderRequest":
        case "tool-cancelOrderRequest":
          if (part.output?.request?.id) knowledge.requests.set(part.output.request.id, part.output.request);
          if ("createdCustomer" in part.output && part.output.createdCustomer) knowledge.customers.set(part.output.createdCustomer.id, part.output.createdCustomer);
          break;
        case "tool-findProducts":
          remember(knowledge, part.output.matches);
          break;
        case "tool-findCompatible":
          remember(knowledge, part.output.products);
          break;
        case "tool-checkAvailability": {
          const result = part.output;
          remember(knowledge, [result.product, ...(result.alternatives ?? []), ...(result.candidates ?? [])]);
          if (result.product) knowledge.checks.set(result.product.sku, result);
          break;
        }
        case "tool-suggestAddOns": {
          const { suggestions, customer } = part.output;
          remember(knowledge, (suggestions ?? []).map((suggestion) => suggestion.product));
          if (customer) knowledge.customers.set(customer.id, customer);
          break;
        }
        case "tool-identifyCustomer":
          for (const customer of [part.output.customer, ...(part.output.candidates ?? [])]) {
            if (customer) knowledge.customers.set(customer.id, customer);
          }
          break;
        case "tool-getRecentOrders":
          knowledge.customers.set(part.output.customer.id, part.output.customer);
          break;
      }
    }
  }
  return knowledge;
}

function latestDate(dates: string[]): string | undefined {
  return dates.length === 0 ? undefined : dates.reduce((a, b) => (a > b ? a : b));
}

const inGrosze = (amount: number) => Math.round(amount * 100);

/** The server's own sum, in whole grosze: the customer must not confirm another amount than the one that is sent. */
const netTotal = (lines: SummaryLine[]) => lines.reduce((sum, line) => sum + line.quantity * inGrosze(line.unitPrice ?? 0), 0) / 100;
const withVat = (net: number, vatRate: number) => Math.round(inGrosze(net) * (1 + vatRate)) / 100;

/** A cheap product's gross price is rounded too much to show the rate, so the dearest one is asked. */
function rateFromPrices(items: CatalogueItem[]): number | undefined {
  const dearest = items.toSorted((a, b) => b.unitPrice - a.unitPrice)[0];
  return dearest?.unitPriceGross === undefined ? undefined : Math.round((dearest.unitPriceGross / dearest.unitPrice - 1) * 100) / 100;
}

/**
 * The approval step only carries skus and quantities, so the summary the customer confirms is
 * rebuilt from what the assistant already showed in this conversation.
 */
export function previewOrder(
  input: Pick<AgentTools["requestOrder"]["input"], "lines" | "relatedOrderId">,
  knowledge: Knowledge,
): OrderSummaryData {
  const shipDates: string[] = [];
  const deliveryDates: string[] = [];
  let unknownShip = false;
  let unknownDelivery = false;
  const lines = (input.lines ?? []).map((line): SummaryLine => {
    const item = knowledge.catalogue.get(line.sku);
    if (!item) {
      unknownShip = true;
      unknownDelivery = true;
      return { sku: line.sku, name: line.sku, quantity: line.quantity };
    }
    const check = knowledge.checks.get(line.sku);
    const fromStock = Math.max(0, Math.min(line.quantity, item.available));
    const toOrder = line.quantity - fromStock;
    const exact = check?.requestedQuantity === line.quantity ? check : undefined;
    if (exact?.shipDate) {
      shipDates.push(exact.shipDate);
      if (exact.deliveryDate) deliveryDates.push(exact.deliveryDate);
      else unknownDelivery = true;
    } else {
      unknownDelivery = true;
      const option: OrderOption | undefined = check?.orderOption;
      if (toOrder > 0 && option) shipDates.push(option.expectedDate);
      else if (toOrder > 0) unknownShip = true;
    }
    return {
      sku: line.sku,
      name: item.namePl || item.name,
      nameEn: item.name,
      unit: item.unit,
      unitPl: item.unitPl,
      piecesPerUnit: item.piecesPerUnit,
      quantity: line.quantity,
      unitPrice: item.unitPrice,
      fromStock,
      toOrder,
      toOrderSource: toOrder > 0 ? check?.orderOption?.source : undefined,
    };
  });
  const total = lines.every((line) => line.unitPrice !== undefined) ? netTotal(lines) : undefined;
  const vatRate = [...knowledge.checks.values()].find((check) => check.vatRate !== undefined)?.vatRate;
  const rate = vatRate ?? rateFromPrices(lines.flatMap((line) => knowledge.catalogue.get(line.sku) ?? []));
  return {
    relatedOrderId: input.relatedOrderId,
    lines,
    total,
    totalGross: total !== undefined && rate !== undefined ? withVat(total, rate) : undefined,
    vatRate,
    shipDate: unknownShip ? undefined : latestDate(shipDates),
    deliveryDate: unknownShip || unknownDelivery ? undefined : latestDate(deliveryDates),
    allFromStock: lines.every((line) => line.toOrder === 0),
  };
}

/** Who the customer confirms the request is sent by; the e-mail is the one they gave in the chat. */
export type Orderer =
  | ({ kind: "new"; email: string } & NewCustomer)
  | { kind: "account"; customer?: CustomerRef; email: string };

export function previewOrderer(input: AgentTools["requestOrder"]["input"], knowledge: Knowledge): Orderer {
  if (input.newCustomer) return { kind: "new", ...input.newCustomer, email: input.proof };
  return {
    kind: "account",
    customer: input.customerId ? knowledge.customers.get(input.customerId) : undefined,
    email: input.proof,
  };
}

export function summaryFromRequest(
  request: ChatOrderRequest,
  catalogue?: Map<string, CatalogueItem>,
): OrderSummaryData {
  const allFromStock = request.lines.every((line) => line.toOrder === 0);
  return {
    customer: request.customer,
    relatedOrderId: request.relatedOrderId,
    lines: request.lines.map((line) => {
      const item = catalogue?.get(line.sku);
      const namePl = line.namePl || item?.namePl;
      return {
        sku: line.sku,
        name: namePl || line.name,
        nameEn: line.name,
        unit: item?.unit,
        unitPl: line.unitPl || item?.unitPl,
        piecesPerUnit: line.piecesPerUnit ?? item?.piecesPerUnit,
        quantity: line.quantity,
        unitPrice: line.unitPrice,
        fromStock: line.fromStock,
        toOrder: line.toOrder,
        toOrderSource: line.toOrderSource,
        addedAt: line.addedAt,
      };
    }),
    total: request.total,
    totalGross: request.totalGross,
    shipDate: request.expectedDate,
    deliveryDate: request.deliveryDate,
    allFromStock,
  };
}

export type AmendmentPreview = {
  requestId: string;
  /** Only the lines being added. */
  lines: SummaryLine[];
  /** The request as last seen in this conversation; absent when it was sent in another one. */
  request?: ChatOrderRequest;
  /** Totals of the whole request with the added lines; absent when a price or the request is not known. */
  total?: number;
  totalGross?: number;
  vatRate?: number;
  /** The day the whole request can ship with the added lines; absent when it cannot be determined. */
  shipDate?: string;
  /** The new delivery address, when the amendment changes it. */
  delivery?: DeliveryAddress;
};

/** A stock ship date does not depend on the quantity as long as stock covers it. */
function lineShipDate(sku: string, quantity: number, knowledge: Knowledge): string | undefined {
  const check = knowledge.checks.get(sku);
  if (!check?.shipDate) return undefined;
  if (check.requestedQuantity === quantity) return check.shipDate;
  const available = check.product?.available ?? 0;
  return check.status === "available" && quantity <= available ? check.shipDate : undefined;
}

export function previewAmendment(
  input: AgentTools["amendOrderRequest"]["input"],
  knowledge: Knowledge,
): AmendmentPreview {
  const request = knowledge.requests.get(input.requestId);
  const added = previewOrder({ lines: input.lines ?? [] }, knowledge);
  const addedNet = added.total;
  const vatRate =
    added.vatRate ??
    (request && request.total > 0
      ? Math.round((request.totalGross / request.total - 1) * 100) / 100
      : undefined);
  const total =
    request && addedNet !== undefined ? Math.round((request.total + addedNet) * 100) / 100 : undefined;
  const dates = added.lines.map((line) => lineShipDate(line.sku, line.quantity, knowledge));
  const lineDates = dates.every((date) => date !== undefined) ? (dates as string[]) : undefined;
  return {
    requestId: input.requestId,
    lines: added.lines,
    request,
    total,
    totalGross:
      total !== undefined && vatRate !== undefined ? withVat(total, vatRate) : undefined,
    vatRate,
    shipDate: request && lineDates ? latestDate([request.expectedDate, ...lineDates]) : undefined,
    delivery: input.delivery,
  };
}

export type DeliveryPreview = { delivery: DeliveryAddress; fromAccount: boolean };

/**
 * The browser never has the account's street before sending, so an account address shows the company and its city
 * from identifyCustomer and leaves the street empty.
 */
export function previewDelivery(input: AgentTools["requestOrder"]["input"], knowledge: Knowledge): DeliveryPreview | undefined {
  const delivery = input.delivery;
  if (!delivery) return undefined;
  if (!("accountAddress" in delivery)) return { delivery, fromAccount: false };
  const customer = input.customerId ? knowledge.customers.get(input.customerId) : undefined;
  return {
    delivery: {
      recipient: delivery.recipient ?? customer?.company ?? "",
      street: "",
      postalCode: "",
      city: customer?.city ?? "",
      ...(delivery.phone && { phone: delivery.phone }),
    },
    fromAccount: true,
  };
}

export type SalesDocument = "invoice" | "receipt";

/** Mirrors the server: a receipt when the customer asked for one or the account, new or old, has no tax id. */
export function salesDocument(input: AgentTools["requestOrder"]["input"], knowledge: Knowledge): SalesDocument {
  const withoutTaxId = input.newCustomer ? !input.newCustomer.taxId?.trim() : knowledge.customers.get(input.customerId ?? "")?.withoutTaxId === true;
  return input.receipt === true || withoutTaxId ? "receipt" : "invoice";
}
