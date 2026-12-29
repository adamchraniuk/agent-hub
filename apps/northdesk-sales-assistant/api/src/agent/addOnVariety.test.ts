import { expect, test } from "bun:test";
import type { AgentTools, Customer } from "../../../shared/types.ts";
import {
  createMemoryCustomers,
  createMemoryInventory,
  createMemoryOrderRequests,
  createMemoryOrders,
  createMemorySupply,
  inMemory,
} from "../backoffice/memory.ts";
import { createMemoryPurchasePatterns } from "../backoffice/patterns.ts";
import { CUSTOMERS, ORDER_ARCHIVE, ORDERS, PRODUCTS, STOCK, SUBSTITUTES, SUPPLY } from "../data.ts";
import { createTools } from "./tools.ts";

type Input = AgentTools["suggestAddOns"]["input"];
type Output = AgentTools["suggestAddOns"]["output"];

const TODAY = "2026-12-17";

const deps = inMemory({
    inventory: createMemoryInventory(PRODUCTS, STOCK),
    customers: createMemoryCustomers(CUSTOMERS),
    orders: createMemoryOrders(ORDERS),
    patterns: createMemoryPurchasePatterns([...ORDERS, ...ORDER_ARCHIVE]),
    supply: createMemorySupply(SUPPLY, SUBSTITUTES),
    orderRequests: createMemoryOrderRequests(),
});
const tools = createTools(
  deps,
  undefined,
  new Date(`${TODAY}T10:00:00Z`),
);

function suggest(input: Input): Promise<Output> {
  const execute = tools.suggestAddOns.execute as unknown as (input: Input, options: object) => Promise<Output>;
  return execute(input, { toolCallId: "variety", messages: [], context: {} });
}

const history = [...ORDERS, ...ORDER_ARCHIVE];

function mostBought(customer: Customer, count: number): string[] {
  const orders = new Map<string, number>();
  for (const order of history) {
    if (order.customerId !== customer.id || order.status === "cancelled") continue;
    for (const sku of new Set(order.lines.map((line) => line.sku))) orders.set(sku, (orders.get(sku) ?? 0) + 1);
  }
  return [...orders]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, count)
    .map(([sku]) => sku);
}

test("on the real data, the top add-on depends on the customer, the basket and what was already offered", async () => {
  const regulars = CUSTOMERS.filter((customer) => history.filter((order) => order.customerId === customer.id).length >= 10);
  const baskets = regulars.flatMap((customer) => mostBought(customer, 3).map((sku) => ({ customer, sku })));

  const topsByProduct = new Map<string, Set<string>>();
  const tops = new Set<string>();
  const anonymousTops = new Set<string>();
  const reasons: Record<string, number> = {};
  let withTop = 0;
  let movedByExclude = 0;
  let ownFirst = 0;
  const afterTops = new Set<string>();
  let reorderOfferedBefore = 0;
  let reorderOfferedAfter = 0;
  const afterReasons: Record<string, number> = {};
  let ownInFirstTwo = 0;
  for (const { customer, sku } of baskets) {
    const proven = { skus: [sku], customerId: customer.id, proof: customer.contact.email };
    const result = await suggest(proven);
    expect(await suggest(proven)).toEqual(result);
    expect(result.suggestions.length).toBeLessThanOrEqual(3);
    for (const suggestion of result.suggestions) {
      if (suggestion.shipDate) expect([suggestion.product.sku, suggestion.reason]).toEqual([suggestion.product.sku, "fits_device"]);
      else expect(suggestion.product.available).toBeGreaterThan(0);
      if (suggestion.product.cartridgeCode) expect([suggestion.product.sku, suggestion.reason]).not.toEqual([suggestion.product.sku, "bought_together"]);
      expect(suggestion.product.sku).not.toBe(sku);
      if (suggestion.reason === "reorder_due") {
        expect(suggestion.anchorSku).toBeUndefined();
        expect([suggestion.product.sku, PRODUCTS.find((product) => product.sku === suggestion.product.sku)?.consumable]).toEqual([
          suggestion.product.sku,
          true,
        ]);
        const since = (Date.parse(TODAY) - Date.parse(suggestion.lastBoughtAt ?? "")) / 86_400_000;
        expect(since).toBeLessThanOrEqual(3 * (suggestion.usualIntervalDays ?? 0) + 1);
        expect(suggestion.lastBoughtAt).toMatch(/^\d{4}-\d{2}-\d{2}$/);
        expect(suggestion.usualIntervalDays).toBeGreaterThan(0);
      } else {
        expect(suggestion).toMatchObject({ anchorSku: sku, customerBoughtTogether: expect.any(Number) });
      }
    }
    const anonymous = (await suggest({ skus: [sku] })).suggestions[0];
    if (anonymous) anonymousTops.add(anonymous.product.sku);
    if (result.suggestions[0] && result.suggestions[0].product.sku !== anonymous?.product.sku) ownFirst += 1;
    if (result.suggestions.slice(0, 2).some((item) => item.product.sku !== anonymous?.product.sku && item.reason !== "bought_together")) {
      ownInFirstTwo += 1;
    }

    const top = result.suggestions[0];
    if (!top) continue;
    withTop += 1;
    tops.add(top.product.sku);
    reasons[top.reason] = (reasons[top.reason] ?? 0) + 1;
    topsByProduct.set(sku, (topsByProduct.get(sku) ?? new Set()).add(top.product.sku));

    // The same basket right after an order: a request holding just that product.
    const product = (await deps.inventory.stock()).get(sku);
    if (product) {
      const request = await deps.orderRequests.add(
        {
          customer: { id: customer.id, company: customer.company, city: customer.city },
          contact: { name: customer.contact.name, email: customer.contact.email },
          verification: "registered_email",
          delivery: { recipient: customer.contact.name, street: "ul. Testowa 1", postalCode: "00-001", city: customer.city },
          lines: [{ sku, name: product.name, namePl: product.namePl, unitPl: product.unitPl, quantity: 1, unitPrice: product.unitPrice, fromStock: 1, toOrder: 0 }],
          total: product.unitPrice,
          totalGross: product.unitPrice,
          expectedDate: TODAY,
          deliveryDate: TODAY,
        },
        new Date(`${TODAY}T10:00:00Z`),
      );
      const after = await suggest({ ...proven, afterRequestId: request.id });
      expect(after.context).toBe("after_order");
      const reasons = after.suggestions.map((item) => item.reason);
      const firstReorder = reasons.indexOf("reorder_due");
      if (firstReorder >= 0) expect(reasons.slice(firstReorder).every((reason) => reason === "reorder_due")).toBe(true);
      if (after.suggestions.slice(0, 2).some((item) => item.reason === "reorder_due")) reorderOfferedAfter += 1;
      if (result.suggestions.slice(0, 2).some((item) => item.reason === "reorder_due")) reorderOfferedBefore += 1;
      const afterTop = after.suggestions[0];
      if (afterTop) {
        afterTops.add(afterTop.product.sku);
        afterReasons[afterTop.reason] = (afterReasons[afterTop.reason] ?? 0) + 1;
      }
    }

    const next = (await suggest({ ...proven, exclude: [top.product.sku] })).suggestions[0];
    expect(next?.product.sku).not.toBe(top.product.sku);
    if (next) movedByExclude += 1;
  }
  const productsWithDifferentTops = [...topsByProduct].filter(([, found]) => found.size > 1).map(([sku]) => sku);

  console.log(
    `add-on variety: ${regulars.length} customers with 10+ orders, ${baskets.length} baskets, ${withTop} with a suggestion; ` +
      `${tops.size} distinct top suggestions with proof (${anonymousTops.size} without); top reasons ${JSON.stringify(reasons)}; ` +
      `${productsWithDifferentTops.length} products whose top differs by customer (${productsWithDifferentTops.join(", ")}); ` +
      `excluding the top gives another suggestion in ${movedByExclude} of ${withTop}; ` +
      `first suggestion differs from the one anyone gets in ${ownFirst}, and one of the two offered is the customer's own in ${ownInFirstTwo}; ` +
      `after an order: ${afterTops.size} distinct top suggestions, top reasons ${JSON.stringify(afterReasons)}; ` +
      `a reorder among the two offered in ${reorderOfferedBefore} baskets before an order, ${reorderOfferedAfter} after one`,
  );
  expect(regulars.length).toBeGreaterThanOrEqual(20);
  expect(withTop).toBeGreaterThanOrEqual(55);
  expect(tops.size).toBeGreaterThanOrEqual(18);
  expect(tops.size).toBeGreaterThan(anonymousTops.size);
  expect(productsWithDifferentTops.length).toBeGreaterThanOrEqual(1);
  expect(movedByExclude).toBeGreaterThanOrEqual(40);
});
