import type {
  AddOnSuggestion,
  Customer,
  Order,
  OrderRequest,
  StockItem,
  StockRequest,
  SupplyTerms,
} from "../../../shared/types.ts";
import type { Resolution } from "./catalogue.ts";

export interface Inventory {
  list(): StockItem[];
  get(sku: string): StockItem | undefined;
  /** SKUs named in the query first, then products ranked by Polish and English words; see catalogue.ts. */
  search(query: string, limit: number): StockItem[];
  /** One product when the words point to it clearly, otherwise up to `limit` candidates to choose from. */
  resolve(query: string, limit: number): Resolution<StockItem>;
  listRequests(): StockRequest[];
  /** Returns the open request for the SKU when one exists, so a repeated request creates nothing new. Throws on an unknown SKU. */
  requestUpdate(sku: string, reason: string): StockRequest;
  /** A count replaces onHand and lastCountedAt. Reservations stay, so `available` is recomputed from the new count. */
  resolveRequest(requestId: string, countedOnHand: number): StockRequest;
}

export interface Customers {
  get(customerId: string): Customer | undefined;
  list(): Customer[];
  /** Matches company identifiers, or an exact registered contact name when requested. */
  search(query: string, limit: number, matchBy?: "contactName"): Customer[];
  /** Creates an account with the next free CUS-#### id. */
  add(customer: Omit<Customer, "id">): Customer;
}

export interface Orders {
  /** Newest first. */
  recent(customerId: string, limit: number): Order[];
}

/** An add-on candidate as the patterns see it; the tool turns `sku` into a catalogue item. */
export type AddOnPattern = Omit<AddOnSuggestion, "product"> & { sku: string };

export interface PurchasePatterns {
  /**
   * Every product worth offering next to the basket, strongest first, each once with its strongest
   * reason; never a basket product or an excluded one. With a customer, their own habits and products
   * due for reordering as of `today` (YYYY-MM-DD) count too. Stock is not considered here. Cancelled
   * orders do not count.
   */
  addOns(
    basket: string[],
    options: {
      customerId?: string;
      exclude?: string[];
      today: string;
      /** Only consumables can be due for reordering; equipment is bought once. */
      reorderable: (sku: string) => boolean;
      /**
       * Whether other buyers' pairings may suggest it. A consumable that must fit a device (toner, staples,
       * pouches) comes only from a device in the basket, one the customer bought, or their own history; all
       * products when omitted.
       */
      pairable?: (sku: string) => boolean;
      /** The consumables a basket product takes when it is a device Northdesk sells (staples for a stapler). */
      fitting?: (sku: string) => string[];
      /** Right after an order: what belongs with the basket ranks before reorder_due. */
      afterOrder?: boolean;
    },
  ): AddOnPattern[];
  /** Every product the customer bought, recent and archived, cancelled orders left out; from `since` (YYYY-MM-DD) on when given. */
  skusBought(customerId: string, since?: string): string[];
}

export interface Supply {
  /** Undefined for a product without terms; it is treated as not orderable. */
  terms(sku: string): SupplyTerms | undefined;
  /** SKUs a buyer would accept instead, in order of preference; empty when nothing is a true substitute. */
  substitutes(sku: string): string[];
}

/** SKU to the SKUs that can stand in for it, as in data/substitutes.json. */
export type Substitutes = Record<string, string[]>;

export type OrderRequestDraft = Omit<OrderRequest, "id" | "status" | "createdAt" | "decidedAt" | "amendedAt">;

export type DecideResult = { ok: true; request: OrderRequest } | { ok: false; reason: "not_found" | "already_decided" };

/** The lines of a request with their totals and dates. */
export type PricedLines = Pick<OrderRequest, "lines" | "total" | "totalGross" | "expectedDate" | "deliveryDate">;

/** What a change in the chat replaces: the lines with their totals and dates, the delivery address, or both. */
export type OrderRequestAmendment = Partial<PricedLines> & Partial<Pick<OrderRequest, "delivery">>;

export interface OrderRequests {
  list(): OrderRequest[];
  get(id: string): OrderRequest | undefined;
  add(draft: OrderRequestDraft, createdAt: Date): OrderRequest;
  /** Staff accept or reject an open request. */
  decide(id: string, decision: "accepted" | "rejected", decidedAt: Date): DecideResult;
  /** The customer withdraws an open request; cancelling it again returns it unchanged. */
  cancel(id: string, cancelledAt: Date): DecideResult;
  /**
   * Replaces what the amendment carries on an open request and sets `amendedAt`, and `deliveryChangedAt` when the
   * address changes; a decided or cancelled one is left as it is.
   */
  amend(id: string, amendment: OrderRequestAmendment, amendedAt: Date): DecideResult;
}
