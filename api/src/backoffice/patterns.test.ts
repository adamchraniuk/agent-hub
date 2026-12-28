import { describe, expect, test } from "bun:test";
import type { Order, OrderStatus } from "../../../shared/types.ts";
import { createMemoryPurchasePatterns } from "./patterns.ts";

let sequence = 0;
const TODAY = "2026-12-17";
const always = () => true;

// Unless a test names the buyer, orders come from a rotating set of accounts, as a real habit does.
function order(skus: string[], customerId?: string, status: OrderStatus = "delivered", placedAt = "2026-03-02"): Order {
  sequence += 1;
  customerId ??= `CUS-9${String(sequence % 7).padStart(3, "0")}`;
  return {
    id: `ORD-${String(sequence).padStart(5, "0")}`,
    customerId,
    placedAt: `${placedAt}T09:00:00.000Z`,
    status,
    lines: skus.map((sku) => ({ sku, name: sku, quantity: 1, unitPrice: 10 })),
    total: skus.length * 10,
  };
}

function times(count: number, skus: string[], customerId?: string, status?: OrderStatus): Order[] {
  return Array.from({ length: count }, () => order(skus, customerId, status));
}

function on(days: string[], skus: string[], customerId: string, status?: OrderStatus): Order[] {
  return days.map((day) => order(skus, customerId, status, day));
}

const skusOf = (patterns: { sku: string }[]) => patterns.map((pattern) => pattern.sku);

describe("bought_together", () => {
  test("reports the anchor, its orders and the share bought together", () => {
    const patterns = createMemoryPurchasePatterns([...times(3, ["PAPER", "TONER"]), order(["PAPER"]), order(["PEN"])]);

    expect(patterns.addOns(["PAPER"], { today: TODAY, reorderable: always })).toEqual([
      { sku: "TONER", reason: "bought_together", anchorSku: "PAPER", ordersWithAnchor: 4, boughtTogether: 3, share: 0.75 },
    ]);
    expect(patterns.addOns([" paper "], { today: TODAY, reorderable: always })).toEqual(patterns.addOns(["PAPER"], { today: TODAY, reorderable: always }));
  });

  test("a pairing below the minimum number of shared orders or buyers is left out", () => {
    const orders = [...times(3, ["PAPER", "TONER"]), ...times(2, ["PAPER", "STAPLES"])];
    const skus = (minOrders?: number) =>
      skusOf(createMemoryPurchasePatterns(orders, { minOrders, minCustomers: 1 }).addOns(["PAPER"], { today: TODAY, reorderable: always }));

    expect(skus()).toEqual(["TONER"]);
    expect(skus(2)).toEqual(["TONER", "STAPLES"]);
    expect(skus(4)).toEqual([]);

    const oneBuyer = [...times(9, ["FILE", "TONER"], "CUS-0000"), ...times(4, ["FILE"])];
    expect(createMemoryPurchasePatterns(oneBuyer).addOns(["FILE"], { today: TODAY, reorderable: always })).toEqual([]);
    expect(skusOf(createMemoryPurchasePatterns(oneBuyer, { minCustomers: 1 }).addOns(["FILE"], { today: TODAY, reorderable: always }))).toEqual(["TONER"]);
  });

  test("cancelled orders and repeated lines do not count", () => {
    const patterns = createMemoryPurchasePatterns([
      ...times(2, ["PAPER", "TONER"]),
      ...times(4, ["PAPER", "TONER"], "CUS-0001", "cancelled"),
    ]);
    expect(patterns.addOns(["PAPER"], { today: TODAY, reorderable: always })).toEqual([]);

    const doubled = createMemoryPurchasePatterns(times(3, ["PAPER", "paper", "TONER"]));
    expect(doubled.addOns(["PAPER"], { today: TODAY, reorderable: always })[0]).toMatchObject({ ordersWithAnchor: 3, boughtTogether: 3, share: 1 });
  });

  test("a staple on most orders anyway is left out, and overlap ranks before shared orders, then SKU", () => {
    const staples = createMemoryPurchasePatterns([
      ...times(4, ["WHITEBOARD", "MARKERS", "PAPER"]),
      ...times(2, ["WHITEBOARD", "PAPER", "FLIPCHART"]),
      ...times(2, ["FLIPCHART", "PAPER"]),
      ...times(40, ["PAPER"]),
    ]);
    expect(skusOf(staples.addOns(["WHITEBOARD"], { today: TODAY, reorderable: always }))).toEqual(["MARKERS"]);

    const overlap = createMemoryPurchasePatterns([
      ...times(4, ["LAMINATOR", "POUCHES"]),
      ...times(5, ["LAMINATOR", "ENVELOPES"]),
      ...times(15, ["ENVELOPES"]),
      order(["LAMINATOR"]),
    ]);
    expect(overlap.addOns(["LAMINATOR"], { today: TODAY, reorderable: always }).map((item) => [item.sku, item.boughtTogether])).toEqual([
      ["POUCHES", 4],
      ["ENVELOPES", 5],
    ]);

    expect(skusOf(createMemoryPurchasePatterns(times(3, ["BOX", "TAPE", "MAILER"])).addOns(["BOX"], { today: TODAY, reorderable: always }))).toEqual([
      "MAILER",
      "TAPE",
    ]);
  });

  test("against a basket, each candidate appears once, with the anchor it pairs with best", () => {
    const patterns = createMemoryPurchasePatterns([
      ...times(3, ["PAPER", "TONER"]),
      ...times(10, ["PAPER"]),
      ...times(4, ["PRINTER", "TONER"]),
      ...times(3, ["PRINTER", "CABLE"]),
    ]);

    // Toner overlaps paper 3/17 and the printer 4/10, so the printer is its anchor; the cable overlaps the printer 3/7.
    expect(patterns.addOns(["PAPER", "PRINTER"], { today: TODAY, reorderable: always })).toEqual([
      { sku: "CABLE", reason: "bought_together", anchorSku: "PRINTER", ordersWithAnchor: 7, boughtTogether: 3, share: 3 / 7 },
      { sku: "TONER", reason: "bought_together", anchorSku: "PRINTER", ordersWithAnchor: 7, boughtTogether: 4, share: 4 / 7 },
    ]);
    expect(skusOf(patterns.addOns(["PAPER"], { today: TODAY, reorderable: always }))).toEqual(["TONER"]);
  });

  test("never returns a basket product or an excluded one", () => {
    const patterns = createMemoryPurchasePatterns(times(3, ["PAPER", "TONER", "PEN"]));

    expect(skusOf(patterns.addOns(["PAPER"], { today: TODAY, reorderable: always }))).toEqual(["PEN", "TONER"]);
    expect(skusOf(patterns.addOns(["PAPER", "TONER"], { today: TODAY, reorderable: always }))).toEqual(["PEN"]);
    expect(skusOf(patterns.addOns(["PAPER"], { exclude: ["pen "], today: TODAY, reorderable: always }))).toEqual(["TONER"]);
    expect(patterns.addOns(["PAPER"], { exclude: ["PEN", "TONER"], today: TODAY, reorderable: always })).toEqual([]);
  });

  test("an unknown SKU has no add-ons", () => {
    const patterns = createMemoryPurchasePatterns(times(3, ["PAPER", "TONER"]));
    expect(patterns.addOns(["NOPE-1"], { today: TODAY, reorderable: always })).toEqual([]);
    expect(patterns.addOns(["NOPE-1"], { customerId: "CUS-0001", today: TODAY, reorderable: always })).toEqual([]);
  });
});

describe("customer_habit", () => {
  test("two of the customer's own orders make a habit that ranks ahead of the general pairings", () => {
    const patterns = createMemoryPurchasePatterns(
      [
        ...times(8, ["PAPER", "TONER"], "CUS-0001"),
        ...times(2, ["PAPER", "FILES"], "CUS-0002"),
        order(["PAPER", "TONER", "PENS"], "CUS-0002"),
        ...times(6, ["FILES"], "CUS-0003"),
      ],
      { minCustomers: 1 },
    );

    expect(patterns.addOns(["PAPER"], { today: TODAY, reorderable: always })).toEqual([
      { sku: "TONER", reason: "bought_together", anchorSku: "PAPER", ordersWithAnchor: 11, boughtTogether: 9, share: 9 / 11 },
    ]);
    expect(patterns.addOns(["PAPER"], { customerId: "cus-0002", today: TODAY, reorderable: always })).toEqual([
      {
        sku: "FILES",
        reason: "customer_habit",
        anchorSku: "PAPER",
        ordersWithAnchor: 11,
        boughtTogether: 2,
        share: 2 / 11,
        customerBoughtTogether: 2,
      },
      {
        sku: "TONER",
        reason: "bought_together",
        anchorSku: "PAPER",
        ordersWithAnchor: 11,
        boughtTogether: 9,
        share: 9 / 11,
        customerBoughtTogether: 1,
      },
    ]);
  });

  test("a habit needs no other buyer, and one shared order is no habit", () => {
    const orders = [...times(9, ["FILE", "TONER"], "CUS-0000"), order(["FILE", "PEN"], "CUS-0001"), ...times(4, ["FILE"])];
    const patterns = createMemoryPurchasePatterns(orders);

    expect(patterns.addOns(["FILE"], { customerId: "CUS-0000", today: TODAY, reorderable: always })).toEqual([
      expect.objectContaining({ sku: "TONER", reason: "customer_habit", customerBoughtTogether: 9 }),
    ]);
    expect(patterns.addOns(["FILE"], { customerId: "CUS-0001", today: TODAY, reorderable: always })).toEqual([]);
  });

  test("the habit with more of the customer's own orders wins, across basket products", () => {
    const patterns = createMemoryPurchasePatterns([
      ...times(2, ["PAPER", "PEN"], "CUS-0001"),
      ...times(3, ["TONER", "LABELS"], "CUS-0001"),
      ...times(2, ["TONER", "PEN"], "CUS-0001"),
    ]);

    expect(patterns.addOns(["PAPER", "TONER"], { customerId: "CUS-0001", today: TODAY, reorderable: always })).toEqual([
      expect.objectContaining({ sku: "LABELS", reason: "customer_habit", anchorSku: "TONER", customerBoughtTogether: 3 }),
      // Two shared orders with either anchor; the tie goes to the anchor where the pairing is more specific.
      expect.objectContaining({ sku: "PEN", reason: "customer_habit", anchorSku: "PAPER", customerBoughtTogether: 2 }),
    ]);
  });
});

describe("reorder_due", () => {
  // Bought on 1 August, 1 September and 1 October: every 31 or 30 days, 30.5 in the middle, reported as 31.
  const monthly = (customerId = "CUS-0001") => on(["2026-08-01", "2026-09-01", "2026-10-01"], ["TONER"], customerId);

  test("a product bought on three orders is due once its usual interval has passed since the last purchase", () => {
    const patterns = createMemoryPurchasePatterns(monthly());

    expect(patterns.addOns(["PAPER"], { customerId: "CUS-0001", today: "2026-11-01", reorderable: always })).toEqual([
      { sku: "TONER", reason: "reorder_due", lastBoughtAt: "2026-10-01", usualIntervalDays: 31 },
    ]);
    expect(patterns.addOns(["PAPER"], { customerId: "CUS-0001", today: "2026-10-31", reorderable: always })).toEqual([]);
    expect(patterns.addOns(["PAPER"], { today: "2026-11-01", reorderable: always })).toEqual([]);
    expect(patterns.addOns(["PAPER"], { customerId: "CUS-0002", today: "2026-11-01", reorderable: always })).toEqual([]);
  });

  test("two purchases, cancelled orders and same-day orders do not make a rhythm", () => {
    const twice = on(["2026-08-01", "2026-09-01"], ["TONER"], "CUS-0001");
    const today = { customerId: "CUS-0001", today: TODAY, reorderable: always };
    expect(createMemoryPurchasePatterns(twice).addOns(["PAPER"], today)).toEqual([]);
    expect(createMemoryPurchasePatterns([...twice, ...on(["2026-10-01"], ["TONER"], "CUS-0001", "cancelled")]).addOns(["PAPER"], today)).toEqual([]);
    expect(createMemoryPurchasePatterns([...twice, ...on(["2026-09-01"], ["TONER"], "CUS-0001")]).addOns(["PAPER"], today)).toEqual([]);
  });

  test("the median interval is used, so one long gap does not stretch it", () => {
    const patterns = createMemoryPurchasePatterns(
      on(["2026-01-05", "2026-06-01", "2026-06-15", "2026-06-29", "2026-07-13"], ["INK"], "CUS-0001"),
    );
    expect(patterns.addOns(["PAPER"], { customerId: "CUS-0001", today: "2026-07-27", reorderable: always })).toEqual([
      { sku: "INK", reason: "reorder_due", lastBoughtAt: "2026-07-13", usualIntervalDays: 14 },
    ]);
    expect(patterns.addOns(["PAPER"], { customerId: "CUS-0001", today: "2026-07-26", reorderable: always })).toEqual([]);
  });

  test("nothing bought within the last 7 days is offered, however short the interval", () => {
    const weekly = createMemoryPurchasePatterns(on(["2026-12-01", "2026-12-04", "2026-12-07"], ["COFFEE"], "CUS-0001"));
    expect(weekly.addOns(["PAPER"], { customerId: "CUS-0001", today: "2026-12-13", reorderable: always })).toEqual([]);
    expect(weekly.addOns(["PAPER"], { customerId: "CUS-0001", today: "2026-12-14", reorderable: always })).toEqual([
      { sku: "COFFEE", reason: "reorder_due", lastBoughtAt: "2026-12-07", usualIntervalDays: 3 },
    ]);
  });

  test("today is injected: orders after it have not happened yet", () => {
    const patterns = createMemoryPurchasePatterns([...monthly(), ...on(["2026-11-01", "2026-12-20"], ["TONER"], "CUS-0001")]);

    expect(patterns.addOns(["PAPER"], { customerId: "CUS-0001", today: "2026-12-17", reorderable: always })).toEqual([
      { sku: "TONER", reason: "reorder_due", lastBoughtAt: "2026-11-01", usualIntervalDays: 31 },
    ]);
    expect(patterns.addOns(["PAPER"], { customerId: "CUS-0001", today: "2026-11-05", reorderable: always })).toEqual([]);
    expect(patterns.addOns(["PAPER"], { customerId: "CUS-0001", today: "2026-12-27", reorderable: always })).toEqual([]);
  });

  test("only up to three usual intervals after the last purchase: later, the habit has lapsed", () => {
    // Every 14 days, last bought 29 September: due from 13 October until 42 days after the last purchase.
    const patterns = createMemoryPurchasePatterns(on(["2026-09-01", "2026-09-15", "2026-09-29"], ["TONER"], "CUS-0001"));
    const due = (today: string) => patterns.addOns(["PAPER"], { customerId: "CUS-0001", today, reorderable: always }).length;
    expect(due("2026-10-12")).toBe(0);
    expect(due("2026-10-13")).toBe(1);
    expect(due("2026-11-10")).toBe(1);
    expect(due("2026-11-11")).toBe(0);
  });

  test("and never more than 60 days past due, however long the rhythm", () => {
    // Every 84 days, last bought 22 June: due from 14 September; three intervals would allow until March.
    const patterns = createMemoryPurchasePatterns(on(["2026-01-05", "2026-03-30", "2026-06-22"], ["ENVELOPES"], "CUS-0001"));
    const due = (today: string) => patterns.addOns(["PAPER"], { customerId: "CUS-0001", today, reorderable: always }).length;
    expect(due("2026-09-13")).toBe(0);
    expect(due("2026-09-14")).toBe(1);
    expect(due("2026-11-13")).toBe(1);
    expect(due("2026-11-14")).toBe(0);
  });

  test("a cartridge is never a general pairing, only the customer's own habit", () => {
    const patterns = createMemoryPurchasePatterns([...times(4, ["PAPER", "TONER"]), ...times(2, ["PAPER", "TONER"], "CUS-0001")]);
    const notCartridge = (sku: string) => sku !== "TONER";
    expect(skusOf(patterns.addOns(["PAPER"], { today: TODAY, reorderable: always }))).toEqual(["TONER"]);
    expect(patterns.addOns(["PAPER"], { today: TODAY, reorderable: always, pairable: notCartridge })).toEqual([]);
    expect(patterns.addOns(["PAPER"], { customerId: "CUS-0002", today: TODAY, reorderable: always, pairable: notCartridge })).toEqual([]);
    expect(
      patterns.addOns(["PAPER"], { customerId: "CUS-0001", today: TODAY, reorderable: always, pairable: notCartridge }).map((item) => [
        item.sku,
        item.reason,
      ]),
    ).toEqual([["TONER", "customer_habit"]]);
  });

  test("equipment is never due for reordering, whatever the rhythm", () => {
    const patterns = createMemoryPurchasePatterns([
      ...on(["2026-09-01", "2026-10-01", "2026-11-01"], ["LAMINATOR"], "CUS-0001"),
      ...on(["2026-09-01", "2026-10-01", "2026-11-01"], ["POUCHES"], "CUS-0001"),
    ]);
    const consumable = (sku: string) => sku !== "LAMINATOR";
    expect(skusOf(patterns.addOns(["PAPER"], { customerId: "CUS-0001", today: TODAY, reorderable: always }))).toEqual([
      "LAMINATOR",
      "POUCHES",
    ]);
    expect(skusOf(patterns.addOns(["PAPER"], { customerId: "CUS-0001", today: TODAY, reorderable: consumable }))).toEqual(["POUCHES"]);
  });

  test("a basket product or an excluded one is not offered for reordering", () => {
    const patterns = createMemoryPurchasePatterns(monthly());
    expect(patterns.addOns(["TONER"], { customerId: "CUS-0001", today: TODAY, reorderable: always })).toEqual([]);
    expect(patterns.addOns(["PAPER"], { customerId: "CUS-0001", exclude: ["toner"], today: TODAY, reorderable: always })).toEqual([]);
  });
});

describe("ranking", () => {
  test("customer_habit, then reorder_due, then bought_together, each product once with its strongest reason", () => {
    const patterns = createMemoryPurchasePatterns([
      ...on(["2026-05-04", "2026-06-01"], ["PAPER", "PEN"], "CUS-0001"),
      ...on(["2026-09-01", "2026-10-01", "2026-11-01"], ["PEN"], "CUS-0001"),
      ...on(["2026-09-01", "2026-10-01", "2026-11-01"], ["INK"], "CUS-0001"),
      ...on(["2026-08-01", "2026-09-01", "2026-10-01", "2026-11-01"], ["LABELS"], "CUS-0001"),
      ...times(3, ["PAPER", "TONER"]),
      ...times(3, ["PAPER", "LABELS"]),
    ]);

    const ranked = patterns.addOns(["PAPER"], { customerId: "CUS-0001", today: TODAY, reorderable: always });
    expect(ranked.map((item) => [item.sku, item.reason])).toEqual([
      // PEN is also due for reordering, but its habit with paper is the stronger reason.
      ["PEN", "customer_habit"],
      // Four purchases beat three; LABELS is also a general pairing with paper.
      ["LABELS", "reorder_due"],
      ["INK", "reorder_due"],
      ["TONER", "bought_together"],
    ]);
    expect(patterns.addOns(["PAPER"], { customerId: "CUS-0001", today: TODAY, reorderable: always })).toEqual(ranked);
    expect(skusOf(patterns.addOns(["PAPER"], { today: TODAY, reorderable: always }))).toEqual(["TONER", "LABELS"]);
  });

  test("right after an order, what belongs with the basket comes before reorder_due, and is the reason it is given", () => {
    const patterns = createMemoryPurchasePatterns([
      ...on(["2026-05-04", "2026-06-01"], ["PAPER", "PEN"], "CUS-0001"),
      ...on(["2026-09-01", "2026-10-01", "2026-11-01"], ["INK"], "CUS-0001"),
      ...on(["2026-08-01", "2026-09-01", "2026-10-01", "2026-11-01"], ["LABELS"], "CUS-0001"),
      ...times(3, ["PAPER", "TONER"]),
      ...times(3, ["PAPER", "LABELS"]),
    ]);
    const options = { customerId: "CUS-0001", today: TODAY, reorderable: always };

    expect(patterns.addOns(["PAPER"], options).map((item) => [item.sku, item.reason])).toEqual([
      ["PEN", "customer_habit"],
      ["LABELS", "reorder_due"],
      ["INK", "reorder_due"],
      ["TONER", "bought_together"],
    ]);
    expect(patterns.addOns(["PAPER"], { ...options, afterOrder: true }).map((item) => [item.sku, item.reason])).toEqual([
      ["PEN", "customer_habit"],
      ["TONER", "bought_together"],
      // Labels are both a pairing with paper and due; after an order the pairing is the reason that fits.
      ["LABELS", "bought_together"],
      ["INK", "reorder_due"],
    ]);
    expect(patterns.addOns([], { ...options, afterOrder: true }).map((item) => item.sku)).toEqual(["LABELS", "INK"]);
  });

  test("a device in the basket brings the consumable it takes, after the customer's own habit and before everything else", () => {
    const patterns = createMemoryPurchasePatterns([
      ...times(3, ["STAPLER", "CLIPS"]),
      ...on(["2026-05-04", "2026-06-01"], ["STAPLER", "PUNCH"], "CUS-0001"),
    ]);
    const options = { today: TODAY, reorderable: always, fitting: (sku: string) => (sku === "STAPLER" ? ["STAPLES"] : []) };
    expect(patterns.addOns(["STAPLER"], options).map((item) => [item.sku, item.reason, item.anchorSku])).toEqual([
      ["STAPLES", "fits_device", "STAPLER"],
      ["CLIPS", "bought_together", "STAPLER"],
    ]);
    expect(patterns.addOns(["STAPLER"], { ...options, customerId: "CUS-0001" }).map((item) => [item.sku, item.reason])).toEqual([
      ["PUNCH", "customer_habit"],
      ["STAPLES", "fits_device"],
      ["CLIPS", "bought_together"],
    ]);
    expect(patterns.addOns(["STAPLER"], { ...options, afterOrder: true })[0]?.reason).toBe("fits_device");
    expect(patterns.addOns(["STAPLER"], { ...options, exclude: ["staples"] }).map((item) => item.sku)).toEqual(["CLIPS"]);
  });

  test("what a customer bought is known, recent and archived, without cancelled orders", () => {
    const patterns = createMemoryPurchasePatterns([
      order(["STAPLER", "PAPER"], "CUS-0001"),
      order(["LAMINATOR"], "CUS-0001", "cancelled"),
      order(["TONER"], "CUS-0002"),
    ]);
    expect(patterns.skusBought("cus-0001").sort()).toEqual(["PAPER", "STAPLER"]);
    expect(patterns.skusBought("CUS-0009")).toEqual([]);
    expect(patterns.skusBought("CUS-0001", "2026-03-03")).toEqual([]);
    expect(patterns.skusBought("CUS-0001", "2026-03-02").sort()).toEqual(["PAPER", "STAPLER"]);
  });

  test("equal reorders go by SKU", () => {
    const patterns = createMemoryPurchasePatterns([
      ...on(["2026-09-01", "2026-10-01", "2026-11-01"], ["ZINC"], "CUS-0001"),
      ...on(["2026-09-01", "2026-10-01", "2026-11-01"], ["ALOE"], "CUS-0001"),
    ]);
    expect(skusOf(patterns.addOns(["PAPER"], { customerId: "CUS-0001", today: TODAY, reorderable: always }))).toEqual(["ALOE", "ZINC"]);
  });
});
