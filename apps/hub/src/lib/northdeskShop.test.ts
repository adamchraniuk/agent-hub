import { expect, test } from "bun:test";
import recorded from "@/testing/recorded/northdesk.json";
import type { SalesMessage } from "./agents/vendor/northdesk/salesChat";
import { quantityIn, shopOf, sumOf } from "./northdeskShop";

const check = (id: string, over: object = {}) => ({ type: "tool-checkAvailability", toolCallId: id, state: "output-available", input: recorded.checkAvailability.input, output: { ...recorded.checkAvailability.output, ...over } });
const toner = { product: { ...recorded.checkAvailability.output.product, sku: "TON-1", unitPrice: 189 }, requestedQuantity: 3 };
const order = (state: string, over: object = {}) => ({ type: "tool-requestOrder", toolCallId: "order", state, input: recorded.requestOrder.input, approval: { id: "a", approved: state === "output-available" }, ...(state === "output-available" && { output: recorded.requestOrder.output }), ...over });
const request = recorded.requestOrder.output.request;
const recent = (openRequests: object[], id = request.customer.id) => ({ type: "tool-getRecentOrders", toolCallId: "recent", state: "output-available", input: {}, output: { customer: { ...request.customer, id }, orders: [{ id: "ORD-1", customerId: id, placedAt: "2026-11-01", status: "delivered", lines: [], total: 100 }], openRequests } });
const shop = (...answers: object[][]) => shopOf(answers.map((parts, i) => ({ id: `m${i}`, role: "assistant", parts })) as unknown as SalesMessage[]);

test("the last check of each product makes the offer, and an order leaves out what it does not name", () => {
  const before = shop([check("1"), check("2", toner)], [check("3", { requestedQuantity: 50 })]);
  expect(before.offer.map(({ product, quantity }) => [product.sku, quantity])).toEqual([["PAP-A4-080", 50], ["TON-1", 3]]);
  expect([before.order, before.fresh]).toEqual([null, true]);
  const asked = shop([check("1"), check("2", toner)], [order("approval-requested")]);
  expect(asked.offer.map(({ quantity }) => quantity)).toEqual([30, 0]);
  expect(asked.offer[0]!.key).not.toBe(before.offer[0]!.key);
  expect(asked.fresh).toBe(false);
});

test("a check after a sent order begins a new offer, and after a refused one it goes on", () => {
  expect(shop([check("1"), order("output-available")], [check("2", toner)]).offer.map(({ product }) => product.sku)).toEqual(["TON-1"]);
  expect(shop([check("1"), order("output-denied")], [check("2", toner)]).offer).toHaveLength(2);
});

test("a call that the app stopped by itself is no order", () => {
  expect(shop([check("1"), order("output-denied", { approval: { id: "a", approved: false, isAutomatic: true } })]).order).toBeNull();
});

test("the history has only what the agent returned, with the last state of each request", () => {
  expect(shop([check("1"), order("approval-requested")]).history).toEqual([]);
  expect(shop([order("output-available")], [recent([request])]).history.map(({ id }) => id)).toEqual([request.id, "ORD-1"]);
  const cancelled = shop([order("output-available")], [{ type: "tool-cancelOrderRequest", toolCallId: "c", state: "output-available", input: {}, output: { request: { ...request, status: "cancelled" } } }]);
  expect(cancelled.requests.get(request.id)!.status).toBe("cancelled");
});

test("a request that is no longer among the open ones of its customer was decided", () => {
  expect(shop([order("output-available")], [recent([])]).requests.get(request.id)!.status).toBe("decided");
  expect(shop([order("output-available")], [recent([], "CUS-OTHER")]).requests.get(request.id)!.status).toBe("open");
});

test("a typed quantity is a whole number that the agent takes, and the sum has no fractions of a grosz", () => {
  expect(["12", " 7 ", "0", "", "1.5", "-2", "10001"].map(quantityIn)).toEqual([12, 7, 0, undefined, undefined, undefined, undefined]);
  const [item] = shop([check("1")]).offer;
  expect(sumOf([{ ...item!, quantity: 30 }, { product: { ...item!.product, unitPrice: 0.1 }, quantity: 3 }])).toBe(567.3);
});
