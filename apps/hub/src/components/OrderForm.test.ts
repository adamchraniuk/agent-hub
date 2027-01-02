import { expect, test } from "bun:test";
import type { AvailabilityResult } from "@/lib/agents/vendor/northdesk/types";
import recorded from "@/testing/recorded/northdesk.json";
import { checkedLine } from "./OrderForm";

const option = { quantity: 2, source: "supplier_order", expectedDate: "2027-01-12" };
const check = (over: object = {}) => ({ ...recorded.checkAvailability.output, product: { ...recorded.checkAvailability.output.product, available: 1 }, requestedQuantity: 3, orderOption: option, ...over }) as unknown as AvailabilityResult;

test("a line says where the missing part comes from only for the quantity that the agent checked", () => {
  expect(checkedLine(check())).toMatchObject({ quantity: 3, fromStock: 1, toOrder: 2, toOrderSource: "supplier_order" });
  const tried = checkedLine(check(), 15);
  expect(tried).toMatchObject({ quantity: 15, fromStock: 1, toOrder: 14 });
  expect([tried.toOrderSource, tried.lacks]).toEqual([undefined, undefined]);
  expect(checkedLine(check(), 1)).toMatchObject({ fromStock: 1, toOrder: 0, note: false });
});

test("a missing part that cannot be ordered is said only after the agent checked that quantity", () => {
  expect(checkedLine(check({ orderOption: undefined })).lacks).toBe(true);
  expect(checkedLine(check({ orderOption: undefined }), 4).lacks).toBeUndefined();
});
