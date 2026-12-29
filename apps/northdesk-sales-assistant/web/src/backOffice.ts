import { computed, reactive } from "vue";
import type { OrderRequest, Page, StockItem, StockRequest } from "../../shared/types.ts";
import { api } from "./api.ts";
import { showFirst, showMore } from "./paging.ts";

export const backOffice = reactive({
  stock: [] as StockItem[],
  stockRequests: [] as StockRequest[],
  orderRequests: [] as OrderRequest[],
  decidedRequests: { items: [], next: undefined } as Page<OrderRequest>,
  loaded: false,
  error: undefined as string | undefined,
  pending: new Set<string>(),
});

export const openStockRequests = computed(() =>
  backOffice.stockRequests.filter((request) => request.status === "open"),
);

export const backOfficeBadge = computed(
  () => backOffice.orderRequests.length + openStockRequests.value.length,
);

function message(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause);
}

export async function refreshBackOffice(): Promise<void> {
  const [stock, stockRequests, orderRequests, decided] = await Promise.allSettled([
    api.stock(),
    api.stockRequests(),
    api.openOrderRequests(),
    api.decidedOrderRequests(),
  ]);
  if (stock.status === "fulfilled") backOffice.stock = stock.value;
  if (stockRequests.status === "fulfilled") backOffice.stockRequests = stockRequests.value;
  if (orderRequests.status === "fulfilled") backOffice.orderRequests = orderRequests.value;
  if (decided.status === "fulfilled") showFirst(backOffice.decidedRequests, decided.value);
  const failed = [stock, stockRequests, orderRequests, decided].find((load) => load.status === "rejected");
  backOffice.error = failed ? message(failed.reason) : undefined;
  backOffice.loaded = true;
}

export async function showMoreDecided(): Promise<void> {
  try {
    await showMore(backOffice.decidedRequests, api.decidedOrderRequests);
  } catch (cause) {
    backOffice.error = message(cause);
  }
}

async function act(key: string, action: () => Promise<unknown>): Promise<boolean> {
  if (backOffice.pending.has(key)) return false;
  backOffice.pending.add(key);
  let failure: string | undefined;
  try {
    await action();
  } catch (cause) {
    failure = message(cause);
  }
  await refreshBackOffice().catch(() => undefined);
  backOffice.pending.delete(key);
  if (failure) backOffice.error = failure;
  return failure === undefined;
}

export function decideOrderRequest(request: OrderRequest, decision: "accepted" | "rejected") {
  return act(request.id, () => api.decideOrderRequest(request, decision));
}

export function resolveStockRequest(requestId: string, countedOnHand: number) {
  return act(requestId, () => api.resolveStockRequest(requestId, countedOnHand));
}

export function requestRecount(sku: string, reason: string) {
  return act(`recount:${sku}`, () => api.createStockRequest(sku, reason));
}
