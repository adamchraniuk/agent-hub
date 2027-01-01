import { expect, test } from "bun:test";
import { PRODUCTS, STOCK } from "../../api/src/data.ts";
import { grossTotal, VAT_RATE } from "../../api/src/backoffice/catalogue.ts";
import { totalFor } from "../../api/src/backoffice/availability.ts";
import { createMemoryInventory } from "../../api/src/backoffice/memory.ts";
import { toCatalogueItem } from "../../api/src/backoffice/catalogue.ts";
import type { AvailabilityResult, CustomerRef } from "../../shared/types.ts";
import { collectKnowledge, previewOrder, salesDocument, type SalesMessage, type SalesPart } from "../src/salesChat.ts";

const items = createMemoryInventory(PRODUCTS, STOCK).list().map((item) => toCatalogueItem(item, "2026-12-17"));
const done = (tool: string, output: object) => ({ type: `tool-${tool}`, toolCallId: tool, state: "output-available", input: {}, output }) as unknown as SalesPart;
const knows = (...parts: SalesPart[]) => collectKnowledge([{ id: "a", role: "assistant", parts } as SalesMessage]);

test("the card shows the same net and gross total as the server will, with the VAT rate known or not", () => {
  const checked = { status: "available", product: items[0], vatRate: VAT_RATE } as unknown as AvailabilityResult;
  for (const knowledge of [knows(done("findProducts", { matches: items })), knows(done("findProducts", { matches: items }), done("checkAvailability", checked))]) {
    const wrong = items.flatMap((item) => Array.from({ length: 300 }, (_, index) => index + 1).flatMap((quantity) => {
      const card = previewOrder({ lines: [{ sku: item.sku, quantity }] }, knowledge);
      const net = totalFor(quantity, item.unitPrice);
      return card.total === net && card.totalGross === grossTotal(net) ? [] : [`${item.sku} × ${quantity}: ${card.total}/${card.totalGross}`];
    }));
    expect(wrong).toEqual([]);
    const lines = items.slice(0, 20).map(({ sku }, index) => ({ sku, quantity: index + 1 }));
    const net = lines.reduce((sum, { quantity }, index) => sum + Math.round(totalFor(quantity, items[index]!.unitPrice) * 100), 0) / 100;
    expect(previewOrder({ lines }, knowledge)).toMatchObject({ total: net, totalGross: grossTotal(net) });
  }
});

test("the card promises a receipt to an account without a tax id, as the server makes one", () => {
  const customer: CustomerRef = { id: "CUS-9", company: "Jan Kowalski", city: "Radom" };
  const order = { customerId: "CUS-9", proof: "jan@example.com", lines: [], delivery: { accountAddress: true as const } };
  const without = { ...customer, withoutTaxId: true as const };
  expect(salesDocument(order, knows(done("identifyCustomer", { status: "identified", customer })))).toBe("invoice");
  expect(salesDocument({ ...order, receipt: true }, knows())).toBe("receipt");
  expect(salesDocument(order, knows(done("identifyCustomer", { status: "identified", customer: without })))).toBe("receipt");
  expect(salesDocument(order, knows(done("requestOrder", { request: { id: "OR-1" }, createdCustomer: without })))).toBe("receipt");
});
