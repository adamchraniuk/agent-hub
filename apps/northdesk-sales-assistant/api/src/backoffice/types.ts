import type {
  AddOnSuggestion,
  Customer,
  Order,
  OrderRequest,
  Page,
  Product,
  StockItem,
  StockRequest,
  SupplyTerms,
} from "../../../shared/types.ts";
import type { PageQuery } from "../core/page.ts";
import type { Stored } from "../core/stored.ts";
import type { Resolution } from "./catalogue.ts";

/** The catalogue with the stock of one moment. */
export interface Stock {
  list(): StockItem[];
  get(sku: string): StockItem | undefined;
  /** SKUs named in the query first, then products ranked by Polish and English words; see catalogue.ts. */
  search(query: string, limit: number): StockItem[];
  /** One product when the words point to it clearly, otherwise up to `limit` candidates to choose from. */
  resolve(query: string, limit: number): Resolution<StockItem>;
}

export interface Recounts {
  listRequests(): StockRequest[];
  /** Returns the open request for the SKU when one exists, so a repeated request creates nothing new. Throws on an unknown SKU. */
  requestUpdate(sku: string, reason: string): StockRequest;
  /** A count replaces onHand and lastCountedAt. Reservations stay, so `available` is recomputed from the new count. */
  resolveRequest(requestId: string, countedOnHand: number): StockRequest;
}

export type Inventory = Stored<Recounts> & {
  products: Product[];
  /** Taken once for each answer, so that all its parts speak of the same moment. */
  stock(): Promise<Stock>;
};

export interface CustomerBook {
  get(customerId: string): Customer | undefined;
  list(): Customer[];
  /** Matches company identifiers, or an exact registered contact name when requested. */
  search(query: string, limit: number, matchBy?: "contactName"): Customer[];
  /** Creates an account with the next free CUS-#### id. */
  add(customer: Omit<Customer, "id">): Customer;
}

export type Customers = Stored<CustomerBook>;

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

export type OrderRequestDraft = Omit<OrderRequest, "id" | "status" | "createdAt" | "decidedAt" | "amendedAt" | "version">;

export type DecideResult = { ok: true; request: OrderRequest } | { ok: false; reason: "not_found" | "already_decided" | "changed" };

/** The lines of a request with their totals and dates. */
export type PricedLines = Pick<OrderRequest, "lines" | "total" | "totalGross" | "expectedDate" | "deliveryDate">;

/** What a change in the chat replaces: the lines with their totals and dates, the delivery address, or both. */
export type OrderRequestAmendment = Partial<PricedLines> & Partial<Pick<OrderRequest, "delivery" | "deliveryChangedBy">>;

/** `alreadyOpen`: nothing new was sent, because this open request of the same sender asks for the same. */
export type SentRequest = { request: OrderRequest; alreadyOpen?: true };

export interface OrderRequestBook {
  /** Oldest first, like every list here. */
  list(): OrderRequest[];
  ofCustomer(customerId: string): OrderRequest[];
  /** Of everybody, or of one customer. */
  open(customerId?: string): OrderRequest[];
  /** Decided and withdrawn ones, the latest decision first. */
  decidedPage(query: PageQuery): Page<OrderRequest>;
  /** Accepted ones that need an Invoice and not a receipt, the latest decision first. */
  invoicedPage(query: PageQuery): Page<OrderRequest>;
  /** The latest request first. */
  pageOfCustomer(customerId: string, query: PageQuery): Page<OrderRequest>;
  get(id: string): OrderRequest | undefined;
  add(draft: OrderRequestDraft, createdAt: Date, sentBy?: string): OrderRequest;
  /** Adds the request unless it was sent already (see `alreadySent`); two at once make one request. `second`: the customer wants one more just like the open one. */
  send(draft: OrderRequestDraft, createdAt: Date, second?: boolean, sentBy?: string): SentRequest;
  /**
   * The login of whoever sent the request in the chat; unknown for one sent before it was kept. It is apart from the request,
   * so that no list, answer of a tool or log can hold it.
   */
  sentBy(id: string): string | undefined;
  /** Staff accept or reject an open request; with `seen`, only when it still has the version they looked at. */
  decide(id: string, decision: "accepted" | "rejected", decidedAt: Date, seen?: number): DecideResult;
  /** The customer withdraws an open request; cancelling it again returns it unchanged. */
  cancel(id: string, cancelledAt: Date): DecideResult;
  /**
   * `change` gets the request as it is now, held until the change is saved, and may refuse by throwing.
   * Replaces what the amendment carries on an open request and sets `amendedAt`, and `deliveryChangedAt` when the
   * address changes; a decided or cancelled one is left as it is.
   */
  amend(id: string, change: (request: OrderRequest) => OrderRequestAmendment, amendedAt: Date): DecideResult;
}

export type OrderRequests = Stored<OrderRequestBook>;

export type Desk = { customers: Customers; orderRequests: OrderRequests };

/**
 * Nobody else opens an account while `work` runs, so what it learned about the accounts stays true, and all it
 * writes is saved together or not at all. It must use only the desk it is given.
 */
export type OpeningAccount = <Result>(work: (desk: Desk) => Promise<Result>) => Promise<Result>;
