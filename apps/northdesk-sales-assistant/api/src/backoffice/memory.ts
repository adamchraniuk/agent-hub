import type {
  Customer,
  Order,
  OrderRequest,
  Product,
  StockItem,
  StockRecord,
  StockRequest,
  SupplyTerms,
} from "../../../shared/types.ts";
import { createCatalogueIndex } from "./catalogue.ts";
import { englishStem, fold } from "./catalogueText.ts";
import { inTurn } from "../core/inTurn.ts";
import { newestFirst } from "../core/page.ts";
import { stored } from "../core/stored.ts";
import { isoDay } from "./availability.ts";
import { alreadySent } from "./orderRequests.ts";
import type {
  CustomerBook,
  Desk,
  Inventory,
  OpeningAccount,
  OrderRequestBook,
  Orders,
  Recounts,
  Stock,
  Substitutes,
  Supply,
} from "./types.ts";

const EXACT_WORD = 2;
const PARTIAL_WORD = 1;

// The shared stemmer leaves "pens" and "envelope" unstemmed, so a shared prefix also counts, at a lower score.
function wordScore(queryWord: string, candidates: string[]): number {
  if (candidates.includes(queryWord)) return EXACT_WORD;
  if (queryWord.length < 3) return 0;
  const partial = candidates.some(
    (candidate) => candidate.length >= 3 && (candidate.startsWith(queryWord) || queryWord.startsWith(candidate)),
  );
  return partial ? PARTIAL_WORD : 0;
}

function score(queryWords: string[], candidates: string[]): number {
  return queryWords.reduce((sum, word) => sum + wordScore(word, candidates), 0);
}

function key(id: string): string {
  return id.trim().toUpperCase();
}

function compact(value: string): string {
  return value.toLowerCase().replace(/[\s\-+()]/g, "");
}

function normalizedName(value: string): string {
  return fold(value).trim().replace(/\s+/g, " ");
}

// Company names are English; legal forms ("Sp. z o.o.") are short words and drop out, so they never match on their own.
function companyWords(text: string): string[] {
  return fold(text)
    .split(/[^a-z0-9]+/)
    .filter((word) => word.length >= 3)
    .map(englishStem);
}

export type MemoryInventory = Stock & Recounts;

export function createMemoryInventory(
  products: Product[],
  stock: StockRecord[],
  today = () => new Date(),
  saved: StockRequest[] = [],
): MemoryInventory {
  const records = new Map(structuredClone(stock).map((record) => [key(record.sku), record]));
  const catalogue = structuredClone(products).map((product) => {
    if (!records.has(key(product.sku))) throw new Error(`No stock record for ${product.sku}`);
    return { product };
  });
  const index = createCatalogueIndex(catalogue.map((entry) => entry.product));
  const requests: StockRequest[] = structuredClone(saved);
  for (const { sku, resolution } of requests) {
    const record = records.get(key(sku));
    const countedAt = resolution && isoDay(new Date(resolution.resolvedAt));
    // A count in data/stock.json made after the saved one replaces it.
    if (!record || !resolution || !countedAt || record.lastCountedAt > countedAt) continue;
    record.onHand = resolution.countedOnHand;
    record.lastCountedAt = countedAt;
  }

  function toItem(product: Product): StockItem {
    const record = records.get(key(product.sku));
    if (!record) throw new Error(`No stock record for ${product.sku}`);
    return structuredClone({
      ...product,
      ...record,
      available: Math.max(0, record.onHand - record.reserved),
      shortfall: Math.max(0, record.reserved - record.onHand),
    });
  }

  function find(sku: string): Product | undefined {
    return catalogue.find((entry) => key(entry.product.sku) === key(sku))?.product;
  }

  return {
    list: () => catalogue.map((entry) => toItem(entry.product)),
    get(sku) {
      const product = find(sku);
      return product && toItem(product);
    },
    search(query, limit) {
      return index
        .rank(query)
        .slice(0, Math.max(0, limit))
        .map((hit) => toItem(hit.item));
    },
    resolve(query, limit) {
      const resolution = index.resolve(query, Math.max(0, limit));
      if (resolution.kind === "found") return { kind: "found", item: toItem(resolution.item) };
      if (resolution.kind === "ambiguous") return { kind: "ambiguous", candidates: resolution.candidates.map(toItem) };
      return { kind: "none", candidates: resolution.candidates.map(toItem) };
    },
    listRequests: () => structuredClone(requests),
    requestUpdate(sku, reason) {
      const product = find(sku);
      if (!product) throw new Error(`Unknown SKU ${sku}`);
      const open = requests.find((request) => request.sku === product.sku && request.status === "open");
      if (open) return structuredClone(open);
      const request: StockRequest = {
        id: `SR-${String(requests.length + 1).padStart(3, "0")}`,
        sku: product.sku,
        productName: product.name,
        reason,
        status: "open",
        createdAt: today().toISOString(),
      };
      requests.push(request);
      return structuredClone(request);
    },
    resolveRequest(requestId, countedOnHand) {
      const request = requests.find((item) => item.id === key(requestId));
      if (!request) throw new Error(`Unknown stock request ${requestId}`);
      if (request.status === "resolved") return structuredClone(request);
      if (!Number.isInteger(countedOnHand) || countedOnHand < 0) {
        throw new Error(`Counted quantity must be a whole number of zero or more, got ${countedOnHand}`);
      }
      const record = records.get(key(request.sku));
      if (!record) throw new Error(`No stock record for ${request.sku}`);
      const now = today();
      request.status = "resolved";
      request.resolution = {
        previousOnHand: record.onHand,
        countedOnHand,
        resolvedAt: now.toISOString(),
      };
      record.onHand = countedOnHand;
      record.lastCountedAt = isoDay(now);
      return structuredClone(request);
    },
  };
}

function customerEntry(customer: Customer) {
  return {
    customer,
    companyWords: companyWords(customer.company),
    contactName: normalizedName(customer.contact.name),
    taxId: compact(customer.taxId),
    email: compact(customer.contact.email),
    phone: compact(customer.contact.phone),
  };
}

const CUSTOMER_ID = /^CUS-(\d+)$/;

export function createMemoryCustomers(customers: Customer[]): CustomerBook {
  const entries = structuredClone(customers).map(customerEntry);
  const ids = new Set<string>();
  for (const { customer } of entries) {
    if (ids.has(key(customer.id))) throw new Error(`Two customers have the id ${customer.id}`);
    ids.add(key(customer.id));
  }

  return {
    add(customer) {
      const highest = Math.max(0, ...entries.map((entry) => Number(CUSTOMER_ID.exec(key(entry.customer.id))?.[1] ?? 0)));
      const created: Customer = { ...structuredClone(customer), id: `CUS-${String(highest + 1).padStart(4, "0")}` };
      entries.push(customerEntry(created));
      return structuredClone(created);
    },
    get(customerId) {
      const entry = entries.find((item) => key(item.customer.id) === key(customerId));
      return entry && structuredClone(entry.customer);
    },
    list: () => entries.map((entry) => structuredClone(entry.customer)),
    search(query, limit, matchBy) {
      if (matchBy === "contactName") {
        const name = normalizedName(query);
        return entries
          .filter((entry) => name && entry.contactName === name)
          .slice(0, Math.max(0, limit))
          .map(({ customer }) => structuredClone(customer));
      }
      const needle = compact(query);
      // Reps paste tax ids with the country prefix and phone numbers without it, so digits match anywhere in the field.
      const digits = needle.replace(/^pl/, "");
      const isNumber = /^\d{6,}$/.test(digits);
      // An e-mail address or a number identifies one account; its words must not pull in similar company names.
      const queryWords = needle.includes("@") || isNumber ? [] : [...new Set(companyWords(query))];

      return entries
        .map((entry) => {
          const byIdentifier =
            entry.email === needle ||
            (needle.includes("@") && entry.email.includes(needle)) ||
            (isNumber && (entry.taxId.includes(digits) || entry.phone.includes(digits)));
          return { entry, byIdentifier, score: score(queryWords, entry.companyWords) };
        })
        .filter((hit) => hit.byIdentifier || hit.score > 0)
        .sort((a, b) => Number(b.byIdentifier) - Number(a.byIdentifier) || b.score - a.score)
        .slice(0, Math.max(0, limit))
        .map((hit) => structuredClone(hit.entry.customer));
    },
  };
}

export function createMemoryOrders(orders: Order[]): Orders {
  const newestFirst = structuredClone(orders).sort(
    (a, b) => b.placedAt.localeCompare(a.placedAt) || b.id.localeCompare(a.id),
  );

  return {
    recent(customerId, limit) {
      return structuredClone(
        newestFirst.filter((order) => key(order.customerId) === key(customerId)).slice(0, Math.max(0, limit)),
      );
    },
  };
}

export function createMemorySupply(terms: SupplyTerms[], substitutes: Substitutes = {}): Supply {
  const bySku = new Map(structuredClone(terms).map((item) => [key(item.sku), item]));
  const insteadOf = new Map(Object.entries(substitutes).map(([sku, skus]) => [key(sku), skus.map(key)]));
  return {
    terms(sku) {
      const found = bySku.get(key(sku));
      return found && structuredClone(found);
    },
    substitutes: (sku) => [...(insteadOf.get(key(sku)) ?? [])],
  };
}

const BASE32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

export type RandomBytes = (count: number) => Uint8Array;

const cryptoBytes: RandomBytes = (count) => crypto.getRandomValues(new Uint8Array(count));

export const byCreation = ({ createdAt, id }: OrderRequest) => ({ at: createdAt, id });
export const byDecision = ({ decidedAt, createdAt, id }: OrderRequest) => ({ at: decidedAt ?? createdAt, id });

// Ids are random, not numbered: a sequential id told anyone the next customer's request number.
export function createMemoryOrderRequests(randomBytes: RandomBytes = cryptoBytes, initial: OrderRequest[] = []): OrderRequestBook {
  const requests: OrderRequest[] = structuredClone(initial);
  const senders = new Map<string, string>();
  function newId(): string {
    for (;;) {
      const id = `OR-${[...randomBytes(6)].map((byte) => BASE32[byte % 32]).join("")}`;
      if (!requests.some((request) => request.id === id)) return id;
    }
  }
  const changed = (request: OrderRequest) => { request.version = (request.version ?? 0) + 1; };
  const find = (id: string) => requests.find((item) => item.id === key(id));
  const add: OrderRequestBook["add"] = (draft, createdAt, sentBy) => {
    const request: OrderRequest = {
      id: newId(),
      ...structuredClone(draft),
      status: "open",
      createdAt: createdAt.toISOString(),
    };
    requests.push(request);
    if (sentBy !== undefined) senders.set(request.id, sentBy);
    return structuredClone(request);
  };
  return {
    list: () => structuredClone(requests),
    ofCustomer: (customerId) => structuredClone(requests.filter((request) => key(request.customer.id) === key(customerId))),
    open: (customerId) =>
      structuredClone(requests.filter((request) => request.status === "open" && (customerId === undefined || key(request.customer.id) === key(customerId)))),
    decidedPage: (query) => structuredClone(newestFirst(requests.filter((request) => request.status !== "open"), byDecision, query)),
    invoicedPage: (query) => structuredClone(newestFirst(requests.filter(({ status, receipt }) => status === "accepted" && !receipt), byDecision, query)),
    pageOfCustomer: (customerId, query) =>
      structuredClone(newestFirst(requests.filter((request) => key(request.customer.id) === key(customerId)), byCreation, query)),
    get(id) {
      const found = find(id);
      return found && structuredClone(found);
    },
    add,
    send: (draft, createdAt, second, sentBy) => structuredClone(alreadySent(requests, draft, second)) ?? { request: add(draft, createdAt, sentBy) },
    sentBy: (id) => senders.get(key(id)),
    decide(id, decision, decidedAt, seen) {
      const request = find(id);
      if (!request) return { ok: false, reason: "not_found" };
      if (request.status !== "open") return { ok: false, reason: "already_decided" };
      if (seen !== undefined && seen !== (request.version ?? 0)) return { ok: false, reason: "changed" };
      changed(request);
      request.status = decision;
      request.decidedAt = decidedAt.toISOString();
      return { ok: true, request: structuredClone(request) };
    },
    cancel(id, cancelledAt) {
      const request = find(id);
      if (!request) return { ok: false, reason: "not_found" };
      if (request.status === "cancelled") return { ok: true, request: structuredClone(request) };
      if (request.status !== "open") return { ok: false, reason: "already_decided" };
      changed(request);
      request.status = "cancelled";
      request.decidedAt = cancelledAt.toISOString();
      return { ok: true, request: structuredClone(request) };
    },
    amend(id, change, amendedAt) {
      const request = find(id);
      if (!request) return { ok: false, reason: "not_found" };
      if (request.status !== "open") return { ok: false, reason: "already_decided" };
      const amendment = change(structuredClone(request));
      changed(request);
      const at = amendedAt.toISOString();
      Object.assign(request, structuredClone(amendment), { amendedAt: at }, amendment.delivery && { deliveryChangedAt: at });
      if (amendment.delivery) delete request.deliveryFromAccount;
      return { ok: true, request: structuredClone(request) };
    },
  };
}

type Books = { inventory: MemoryInventory; customers: CustomerBook; orderRequests: OrderRequestBook };

export function inventoryInMemory(inventory: MemoryInventory): Inventory {
  const { listRequests, requestUpdate, resolveRequest } = stored<Recounts>(inventory);
  return { products: inventory.list(), stock: async () => inventory, listRequests, requestUpdate, resolveRequest };
}

/** Stores that live as long as the program: for tests, scenarios and the terminal. */
export function inMemory<Rest extends object>({ inventory, customers, orderRequests, ...rest }: Books & Rest) {
  const desk: Desk = { customers: stored(customers), orderRequests: stored(orderRequests) };
  const oneByOne = inTurn();
  const openingAccount: OpeningAccount = (work) => oneByOne(() => work(desk));
  return { ...rest, ...desk, inventory: inventoryInMemory(inventory), openingAccount };
}
