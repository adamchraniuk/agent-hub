import type { AddOnReason, AgentTools, Customer } from "../../../shared/types.ts";
import { CUSTOMERS, ORDER_ARCHIVE, ORDERS } from "../data.ts";
import { createWorld, DEFAULT_TODAY } from "./world.ts";

type Output = AgentTools["suggestAddOns"]["output"];

export type VarietyRow = { customerId: string; company: string; sku: string; top?: { sku: string; reason: AddOnReason }; anonymousTop?: string; afterExclude?: string };

/** The same figures as api/src/agent/addOnVariety.test.ts, for the terminal. */
export type Variety = {
  regulars: number;
  baskets: number;
  withTop: number;
  distinctTops: number;
  distinctAnonymousTops: number;
  reasons: Partial<Record<AddOnReason, number>>;
  productsWithDifferentTops: string[];
  movedByExclude: number;
  rows: VarietyRow[];
};

const HISTORY = [...ORDERS, ...ORDER_ARCHIVE];
export const REGULAR_ORDERS = 10;

function mostBought(customer: Customer, count: number): string[] {
  const orders = new Map<string, number>();
  for (const order of HISTORY) {
    if (order.customerId !== customer.id || order.status === "cancelled") continue;
    for (const sku of new Set(order.lines.map((line) => line.sku))) orders.set(sku, (orders.get(sku) ?? 0) + 1);
  }
  return [...orders]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, count)
    .map(([sku]) => sku);
}

/**
 * For every customer with 10 or more orders, each of their three most bought products is a one-product basket:
 * what suggestAddOns offers first with the customer's e-mail as proof, without proof, and once the first offer
 * is excluded. No model is involved.
 */
export async function addOnVariety(day = DEFAULT_TODAY): Promise<Variety> {
  const world = createWorld(day);
  const suggest = async (input: AgentTools["suggestAddOns"]["input"]) => {
    const call = await world.call("suggestAddOns", input);
    if (!call.ok) throw new Error(call.message);
    return call.output as Output;
  };
  const regulars = CUSTOMERS.filter((customer) => HISTORY.filter((order) => order.customerId === customer.id).length >= REGULAR_ORDERS);
  const rows: VarietyRow[] = [];
  for (const customer of regulars) {
    for (const sku of mostBought(customer, 3)) {
      const proven = { skus: [sku], customerId: customer.id, proof: customer.contact.email };
      const first = (await suggest(proven)).suggestions[0];
      const anonymous = (await suggest({ skus: [sku] })).suggestions[0];
      const next = first ? (await suggest({ ...proven, exclude: [first.product.sku] })).suggestions[0] : undefined;
      rows.push({
        customerId: customer.id,
        company: customer.company,
        sku,
        ...(first && { top: { sku: first.product.sku, reason: first.reason } }),
        ...(anonymous && { anonymousTop: anonymous.product.sku }),
        ...(next && { afterExclude: next.product.sku }),
      });
    }
  }
  const withTop = rows.filter((row) => row.top);
  const reasons: Variety["reasons"] = {};
  const topsByProduct = new Map<string, Set<string>>();
  for (const row of withTop) {
    if (!row.top) continue;
    reasons[row.top.reason] = (reasons[row.top.reason] ?? 0) + 1;
    topsByProduct.set(row.sku, (topsByProduct.get(row.sku) ?? new Set()).add(row.top.sku));
  }
  return {
    regulars: regulars.length,
    baskets: rows.length,
    withTop: withTop.length,
    distinctTops: new Set(withTop.map((row) => row.top?.sku)).size,
    distinctAnonymousTops: new Set(rows.flatMap((row) => (row.anonymousTop ? [row.anonymousTop] : []))).size,
    reasons,
    productsWithDifferentTops: [...topsByProduct].filter(([, tops]) => tops.size > 1).map(([sku]) => sku),
    movedByExclude: withTop.filter((row) => row.afterExclude).length,
    rows,
  };
}

export function renderVariety(variety: Variety): string {
  const pad = (text: string, width: number) => (text.length > width ? `${text.slice(0, width - 1)}…` : text.padEnd(width));
  const lines = [
    `Add-on variety on ${DEFAULT_TODAY}: ${variety.regulars} customers with ${REGULAR_ORDERS}+ orders, ${variety.baskets} one-product baskets (each customer's 3 most bought products).`,
    `${variety.withTop} baskets get a suggestion with the customer's e-mail as proof.`,
    `Distinct first suggestions: ${variety.distinctTops} with proof, ${variety.distinctAnonymousTops} without.`,
    `Reasons of the first suggestion: ${Object.entries(variety.reasons).map(([reason, count]) => `${reason} ${count}`).join(", ")}.`,
    `Products whose first suggestion differs by customer: ${variety.productsWithDifferentTops.length} (${variety.productsWithDifferentTops.join(", ")}).`,
    `Excluding the first suggestion leaves another one in ${variety.movedByExclude} of ${variety.withTop}.`,
    "",
    `${pad("CUSTOMER", 9)} ${pad("COMPANY", 24)} ${pad("BASKET", 12)} ${pad("FIRST (PROOF)", 30)} ${pad("WITHOUT PROOF", 13)} AFTER EXCLUDING IT`,
    ...variety.rows.map(
      (row) =>
        `${pad(row.customerId, 9)} ${pad(row.company, 24)} ${pad(row.sku, 12)} ${pad(row.top ? `${row.top.sku} ${row.top.reason}` : "-", 30)} ${pad(row.anonymousTop ?? "-", 13)} ${row.afterExclude ?? "-"}`,
    ),
  ];
  return lines.join("\n");
}
