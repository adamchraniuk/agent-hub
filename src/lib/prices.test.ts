import { expect, test } from "bun:test";
import { PARTS } from "@/testing/parts";
import { withMyPrices } from "./catalog";
import { myPricesSchema } from "./types";
import { inZloty, type Offers, priceInfo, withPrices } from "./prices";

const offers = (part_number: string, typical_price_end: number | null): Offers => ({ from: "2026-12-21", to: "2026-12-27", products: [{ part_number, typical_price_end }] });

test("prices follow the part number, and a part without an offer has no price", () => {
  const parts = PARTS.map((p) => ({ ...p, partNumber: `N-${p.id}` }));
  const next = withPrices(parts, { cpu: offers("N-cpu", 100), psu: offers("N-psu", null) }, 4);
  const price = (id: string) => next.find((p) => p.id === id)!.price;
  expect(price("cpu")).toBe(492);
  expect(price("psu")).toBeNull();
  expect(price("cpu-cheap")).toBeNull();
  expect(price("cooler")).toBe(200);
  expect(inZloty(1, 1)).toBe(1);
  expect(priceInfo({ cpu: offers("x", 1) }, 4, "2026-12-28")).toMatchObject({ to: "2026-12-27", usdPln: 4 });
});

test("the user's own price replaces the estimate, also when there was none", () => {
  const parts = PARTS.map((p) => (p.id === "psu" ? { ...p, price: null } : p));
  const next = withMyPrices(parts, { cpu: 777, psu: 333 });
  expect(["cpu", "psu", "cooler"].map((id) => next.find((p) => p.id === id)!.price)).toEqual([777, 333, 200]);
  expect(myPricesSchema.safeParse({ cpu: -1 }).success).toBe(false);
  expect(myPricesSchema.safeParse({ "../x": 5 }).success).toBe(false);
});
