import { isoDay } from "./availability.ts";
import type { AddOnReason, Order } from "../../../shared/types.ts";
import type { AddOnPattern, PurchasePatterns } from "./types.ts";

const DEFAULT_MIN_ORDERS = 3;
// A customer's own history is short, so two orders of their own already count as their habit.
const MIN_CUSTOMER_ORDERS = 2;
// Decision: pairings are ranked by overlap (shared orders divided by orders containing either product,
// i.e. Jaccard), ties broken by shared orders, so a product that is on most orders anyway is not
// suggested for everything. Lift was rejected: it puts three chance orders of two rarely sold products
// at the top. Below 0.15 a pairing is left out; in the generated data chance pairings stay under 0.12.
const MIN_OVERLAP = 0.15;
// A general pairing must be a habit of several buyers: one account's repeated orders (the owner's own
// test account pairs lever-arch files with high-yield toner nine times) are that account's habit only.
const MIN_CUSTOMERS = 3;
// Two purchases give one interval, which is a coincidence; three give a rhythm.
const MIN_REORDER_PURCHASES = 3;
// Whatever the usual interval, something bought this week is not offered again.
const RECENT_PURCHASE_DAYS = 7;
// Due means the last purchase was between one and three usual intervals ago. Once more than two whole
// intervals have been missed, the customer has stopped buying it from us or no longer needs it, and
// "you usually buy it every 18 days" about notebooks last bought 36 weeks ago reads as not knowing them.
const MAX_INTERVALS_SINCE_LAST = 3;
// And never more than 60 days past due, whatever the rhythm: "last time half a year ago" about bubble
// envelopes bought every 84 days reads as nagging, while two months late is still a reminder.
const MAX_DAYS_PAST_DUE = 60;
const DAY_MS = 86_400_000;

// Decision: the customer's own evidence outranks everyone else's. What they bought with this very
// product (customer_habit) is the most specific; a product they buy regularly and are due to reorder
// (reorder_due) is theirs too but not tied to the basket; what other buyers pair with it
// (bought_together) is the fallback. A consumable that a device in the basket takes (fits_device, the
// staples for a stapler) follows the customer's habit: it is certain to fit, but it is not their history.
// Right after an order the basket is what the customer just decided
// on, so what belongs with it (customer_habit, then bought_together) comes before reorder_due: role-play
// customers read laminating foil offered after a toner order as random. Before an order and for the
// restock check the order stays as it was. Within a reason the stronger evidence wins: a habit by its
// number of the customer's own shared orders, a reorder by its number of purchases, a general pairing by
// overlap, then shared orders. Ties go by SKU, so the same basket, customer and day always give the same
// answer, and the variety comes from the context, never from chance.
const REASON_RANK: Record<AddOnReason, number> = { customer_habit: 0, fits_device: 1, reorder_due: 2, bought_together: 3 };
const AFTER_ORDER_RANK: Record<AddOnReason, number> = { customer_habit: 0, fits_device: 1, bought_together: 2, reorder_due: 3 };

type Candidate = AddOnPattern & { overlap: number; purchases: number };

function key(id: string): string {
  return id.trim().toUpperCase();
}

function increment(counts: Map<string, number>, sku: string) {
  counts.set(sku, (counts.get(sku) ?? 0) + 1);
}

function strength(candidate: Candidate): number[] {
  if (candidate.reason === "customer_habit") {
    return [candidate.customerBoughtTogether ?? 0, candidate.overlap, candidate.boughtTogether ?? 0];
  }
  if (candidate.reason === "reorder_due") return [candidate.purchases];
  return [candidate.overlap, candidate.boughtTogether ?? 0];
}

function compare(a: Candidate, b: Candidate, ranks = REASON_RANK): number {
  const rank = ranks[a.reason] - ranks[b.reason];
  if (rank) return rank;
  const [first, second] = [strength(a), strength(b)];
  for (let index = 0; index < first.length; index += 1) {
    const difference = (second[index] ?? 0) - (first[index] ?? 0);
    if (difference) return difference;
  }
  return 0;
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? (sorted[middle] ?? 0) : ((sorted[middle - 1] ?? 0) + (sorted[middle] ?? 0)) / 2;
}

function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(to) - Date.parse(from)) / DAY_MS);
}

export function createMemoryPurchasePatterns(
  orders: Order[],
  options: { minOrders?: number; minCustomers?: number } = {},
): PurchasePatterns {
  const minOrders = options.minOrders ?? DEFAULT_MIN_ORDERS;
  const minCustomers = options.minCustomers ?? MIN_CUSTOMERS;
  const baskets = orders
    .filter((order) => order.status !== "cancelled")
    .map((order) => ({
      customerId: key(order.customerId),
      day: isoDay(new Date(order.placedAt)),
      skus: [...new Set(order.lines.map((line) => key(line.sku)))],
    }));

  const ordersWith = new Map<string, number>();
  for (const basket of baskets) {
    for (const sku of basket.skus) increment(ordersWith, sku);
  }

  const pairCache = new Map<string, Map<string, { orders: number; buyers: Set<string> }>>();
  function pairs(anchor: string) {
    let found = pairCache.get(anchor);
    if (found) return found;
    found = new Map();
    for (const basket of baskets) {
      if (!basket.skus.includes(anchor)) continue;
      for (const other of basket.skus) {
        if (other === anchor) continue;
        const pair = found.get(other) ?? { orders: 0, buyers: new Set<string>() };
        pair.orders += 1;
        pair.buyers.add(basket.customerId);
        found.set(other, pair);
      }
    }
    pairCache.set(anchor, found);
    return found;
  }

  function ownCompanions(anchor: string, customerId: string): Map<string, number> {
    const counts = new Map<string, number>();
    for (const basket of baskets) {
      if (basket.customerId !== customerId || !basket.skus.includes(anchor)) continue;
      for (const other of basket.skus) if (other !== anchor) increment(counts, other);
    }
    return counts;
  }

  // Orders on the same day are one purchase; orders after `today` have not happened yet as of that day.
  function dueForReorder(customerId: string, today: string, reorderable: (sku: string) => boolean): Candidate[] {
    const days = new Map<string, Set<string>>();
    for (const basket of baskets) {
      if (basket.customerId !== customerId || basket.day > today) continue;
      for (const sku of basket.skus) days.set(sku, (days.get(sku) ?? new Set()).add(basket.day));
    }
    return [...days].flatMap(([sku, bought]) => {
      if (bought.size < MIN_REORDER_PURCHASES || !reorderable(sku)) return [];
      const sorted = [...bought].sort();
      const lastBoughtAt = sorted.at(-1) ?? today;
      const usual = median(sorted.slice(1).map((day, index) => daysBetween(sorted[index] ?? day, day)));
      const since = daysBetween(lastBoughtAt, today);
      if (since < RECENT_PURCHASE_DAYS || since < usual) return [];
      if (since > usual * MAX_INTERVALS_SINCE_LAST || since - usual > MAX_DAYS_PAST_DUE) return [];
      return [
        {
          sku,
          reason: "reorder_due" as const,
          lastBoughtAt,
          usualIntervalDays: Math.round(usual),
          overlap: 0,
          purchases: bought.size,
        },
      ];
    });
  }

  return {
    skusBought(customerId, since) {
      const asked = key(customerId);
      return [
        ...new Set(
          baskets
            .filter((basket) => basket.customerId === asked && (since === undefined || basket.day >= since))
            .flatMap((basket) => basket.skus),
        ),
      ];
    },
    addOns(skus, { customerId, exclude = [], today, reorderable, pairable = () => true, fitting = () => [], afterOrder = false }) {
      const basket = [...new Set(skus.map(key))];
      const skip = new Set([...basket, ...exclude.map(key)]);
      const customer = customerId === undefined ? undefined : key(customerId);
      const best = new Map<string, Candidate>();
      const ranks = afterOrder ? AFTER_ORDER_RANK : REASON_RANK;
      const keep = (candidate: Candidate) => {
        const current = best.get(candidate.sku);
        if (!current || compare(candidate, current, ranks) < 0) best.set(candidate.sku, candidate);
      };

      for (const anchor of [...basket].sort()) {
        const ordersWithAnchor = ordersWith.get(anchor) ?? 0;
        if (ordersWithAnchor === 0) continue;
        const own = customer === undefined ? undefined : ownCompanions(anchor, customer);
        for (const [sku, pair] of pairs(anchor)) {
          if (skip.has(sku)) continue;
          const overlap = pair.orders / (ordersWithAnchor + (ordersWith.get(sku) ?? 0) - pair.orders);
          const customerBoughtTogether = own?.get(sku) ?? 0;
          const reason: AddOnReason | undefined =
            customerBoughtTogether >= MIN_CUSTOMER_ORDERS
              ? "customer_habit"
              : pair.orders >= minOrders && overlap >= MIN_OVERLAP && pair.buyers.size >= minCustomers && pairable(sku)
                ? "bought_together"
                : undefined;
          if (!reason) continue;
          keep({
            sku,
            reason,
            anchorSku: anchor,
            ordersWithAnchor,
            boughtTogether: pair.orders,
            share: pair.orders / ordersWithAnchor,
            ...(own && { customerBoughtTogether }),
            overlap,
            purchases: 0,
          });
        }
      }
      for (const anchor of [...basket].sort()) {
        for (const sku of fitting(anchor).map(key)) {
          if (!skip.has(sku)) keep({ sku, reason: "fits_device", anchorSku: anchor, overlap: 0, purchases: 0 });
        }
      }
      if (customer !== undefined) {
        for (const candidate of dueForReorder(customer, today, reorderable)) if (!skip.has(candidate.sku)) keep(candidate);
      }

      return [...best.values()]
        .sort((a, b) => compare(a, b, ranks) || a.sku.localeCompare(b.sku))
        .map(({ overlap: _overlap, purchases: _purchases, ...pattern }) => pattern);
    },
  };
}
