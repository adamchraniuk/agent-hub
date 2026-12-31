import type { SalesMessage, SalesPart } from "./agents/vendor/northdesk/salesChat";
import type { AvailabilityResult, CatalogueItem, ChatOrderRequest, Order } from "./agents/vendor/northdesk/types";

export type ShopTab = "offer" | "order" | "history";
export type OrderPart = Extract<SalesPart, { type: "tool-requestOrder" | "tool-amendOrderRequest" }>;
/** `decided`: the agent no longer lists it among the open ones, and does not say how the staff decided. */
export type RequestStatus = ChatOrderRequest["status"] | "decided";

export interface OfferItem {
  /** Changes with everything that sets the quantity, so a quantity typed before that is dropped. */
  key: string;
  /** The answer that the product comes from. */
  checkedBy: string;
  product: CatalogueItem;
  /** Zero when the last order left the product out. */
  quantity: number | undefined;
  check: AvailabilityResult;
}
export interface PastRequest { request: ChatOrderRequest; status: RequestStatus }
export type Past = { id: string; at: string; company: string; net: number } & ({ request: PastRequest } | { order: Order });

export interface Shop {
  offer: OfferItem[];
  /** The last order or change of an order that the customer saw. */
  order: { messageId: string; part: OrderPart; at: number } | null;
  /** Something was checked after that order, so the offer is a new one. */
  fresh: boolean;
  requests: ReadonlyMap<string, PastRequest>;
  /** What the agent returned after its own check of the customer. Newest first. */
  history: Past[];
  /** The parts with a card, for the window that follows an answer. */
  cards: { key: string; tab: ShopTab }[];
}

export const partKey = (message: { id: string }, part: { toolCallId: string }) => `${message.id} ${part.toolCallId}`;
export const isOrderPart = (part: SalesPart): part is OrderPart => part.type === "tool-requestOrder" || part.type === "tool-amendOrderRequest";
export const isWaiting = (part: SalesPart): boolean => "state" in part && part.state === "approval-requested" && !part.approval.isAutomatic;
export const isRefused = (part: SalesPart): boolean => "state" in part && (part.state === "output-denied" || (part.state === "approval-responded" && !part.approval.approved));

const isSeen = (part: OrderPart) => part.state === "output-available" || part.state === "output-error" || part.state === "approval-requested" || part.state === "approval-responded" || part.state === "output-denied";

/** The state of the shopping, read from the answers of the agent. The hub asks Northdesk for nothing itself. */
export function shopOf(thread: SalesMessage[]): Shop {
  const offer = new Map<string, OfferItem>();
  const requests = new Map<string, PastRequest>();
  const orders = new Map<string, { order: Order; company: string }>();
  const cards: Shop["cards"] = [];
  let order: Shop["order"] = null;
  let fresh = false;
  let sent = false;
  const keep = (request: ChatOrderRequest) => requests.set(request.id, { request, status: request.status });

  thread.forEach((message, at) => {
    for (const part of message.parts) {
      if (!("toolCallId" in part)) continue;
      const key = partKey(message, part);
      if (isOrderPart(part)) {
        if (!isSeen(part) || ("approval" in part && part.approval?.isAutomatic)) continue;
        order = { messageId: message.id, part, at };
        fresh = false;
        cards.push({ key, tab: "order" });
        if (part.type === "tool-requestOrder") {
          const wanted = new Map((part.input?.lines ?? []).map((line) => [line.sku, line.quantity]));
          for (const [sku, item] of offer) offer.set(sku, { ...item, key: `${key} ${sku}`, quantity: wanted.get(sku) ?? 0 });
        }
        if (part.state === "output-available") {
          sent = true;
          keep(part.output.request);
        }
        continue;
      }
      if (part.state !== "output-available") continue;
      if (part.type === "tool-checkAvailability" && part.output.product) {
        if (sent) offer.clear();
        sent = false;
        fresh = true;
        const { product, requestedQuantity } = part.output;
        offer.set(product.sku, { key, checkedBy: key, product, quantity: requestedQuantity, check: part.output });
        cards.push({ key, tab: "offer" });
      } else if (part.type === "tool-cancelOrderRequest") {
        keep(part.output.request);
        cards.push({ key, tab: "history" });
      } else if (part.type === "tool-getRecentOrders") {
        const { customer, orders: placed, openRequests } = part.output;
        for (const one of placed) orders.set(one.id, { order: one, company: customer.company });
        const open = new Set(openRequests.map(({ id }) => id));
        for (const { request, status } of requests.values()) if (status === "open" && request.customer.id === customer.id && !open.has(request.id)) requests.set(request.id, { request, status: "decided" });
        openRequests.forEach(keep);
        cards.push({ key, tab: "history" });
      }
    }
  });

  const history: Past[] = [
    ...[...requests.values()].map((one) => ({ id: one.request.id, at: one.request.createdAt, company: one.request.customer.company, net: one.request.total, request: one })),
    ...[...orders.values()].map(({ order: one, company }) => ({ id: one.id, at: one.placedAt, company, net: one.total, order: one })),
  ];
  return { offer: [...offer.values()], order, fresh, requests, history: history.sort((a, b) => b.at.localeCompare(a.at)), cards };
}

/** The agent takes no more in one line. */
export const MOST = 10_000;
/** What a person typed as a quantity. Undefined when it is not one. */
export const quantityIn = (typed: string): number | undefined => (/^\d+$/.test(typed.trim()) && Number(typed) <= MOST ? Number(typed) : undefined);
export const sumOf = (items: { product: CatalogueItem; quantity: number | undefined }[]) => items.reduce((sum, { product, quantity }) => sum + Math.round((quantity ?? 0) * product.unitPrice * 100), 0) / 100;
