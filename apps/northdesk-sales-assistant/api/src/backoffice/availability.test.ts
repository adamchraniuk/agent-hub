import { describe, expect, test } from "bun:test";
import type { Product, StockItem, StockRecord, SupplyTerms } from "../../../shared/types.ts";
import {
  alternativesFor,
  assessAvailability,
  checkAvailability,
  orderOptionFor,
  roundUpTo,
  totalFor,
  type AvailabilityContext,
} from "./availability.ts";
import { grossTotal, toCatalogueItem, VAT_RATE } from "./catalogue.ts";
import { createMemoryInventory } from "./memory.ts";
import { addWorkingDays, easterSunday, isWorkingDay, nextWorkingDay, polishHolidays } from "./workingDays.ts";

function product(sku: string, namePl: string, name: string, category: string, unitPrice: number, keywords: string[] = []): Product {
  return { sku, name, namePl, keywords, category, unit: "piece", unitPl: "szt.", unitPrice };
}

const PRODUCTS: Product[] = [
  product("TON-BLK", "Toner laserowy, czarny, standardowa wydajność", "Laser toner, black, standard yield", "Toner", 189, ["toner czarny"]),
  product("TON-BLX", "Toner laserowy, czarny, wysoka wydajność", "Laser toner, black, high yield", "Toner", 289, ["toner czarny", "wysokowydajny"]),
  product("TON-CYN", "Toner laserowy, błękitny (cyan)", "Laser toner, cyan", "Toner", 219),
  product("TON-DRM", "Bęben do drukarki laserowej", "Laser printer drum unit", "Toner", 279),
  product("PAP-A4", "Papier ksero A4 80 g, biały", "Copy paper A4 80 g, white", "Paper", 18.9, ["papier a4"]),
  product("PAP-A3", "Papier ksero A3 80 g, biały", "Copy paper A3 80 g, white", "Paper", 38.9),
  product("PAP-EOL", "Papier kolorowy A4 80 g", "Coloured paper A4 80 g", "Paper", 32),
  product("PAP-R80", "Papier z recyklingu A4 80 g", "Recycled paper A4 80 g", "Paper", 20.4),
];

function record(sku: string, onHand: number, reserved = 0, restock?: StockRecord["restock"]): StockRecord {
  return { sku, onHand, reserved, lastCountedAt: "2026-12-01", ...(restock && { restock }) };
}

const STOCK: StockRecord[] = [
  record("TON-BLK", 10),
  record("TON-BLX", 3, 1),
  record("TON-CYN", 0, 0, { date: "2026-12-22", quantity: 30 }),
  record("TON-DRM", 40),
  record("PAP-A4", 120, 180, { date: "2026-12-21", quantity: 100 }),
  record("PAP-A3", 300),
  record("PAP-EOL", 4),
  record("PAP-R80", 500),
];

const SUPPLY: SupplyTerms[] = [
  { sku: "TON-BLK", orderable: true, leadTimeDays: 5, orderMultiple: 1 },
  { sku: "TON-BLX", orderable: true, leadTimeDays: 3, orderMultiple: 4 },
  { sku: "TON-CYN", orderable: true, leadTimeDays: 2, orderMultiple: 1 },
  { sku: "TON-DRM", orderable: true, leadTimeDays: 2, orderMultiple: 1 },
  { sku: "PAP-A4", orderable: true, leadTimeDays: 2, orderMultiple: 5 },
  { sku: "PAP-A3", orderable: true, leadTimeDays: 2, orderMultiple: 5 },
  { sku: "PAP-EOL", orderable: false, leadTimeDays: 2, orderMultiple: 5 },
  { sku: "PAP-R80", orderable: true, leadTimeDays: 2, orderMultiple: 5 },
];

const SUBSTITUTES: Record<string, string[]> = {
  "PAP-A4": ["PAP-R80"],
  "TON-BLK": ["TON-BLX"],
  "TON-BLX": ["TON-BLK"],
};

// 2026-12-17 is a Thursday.
const TODAY = "2026-12-17";

function setup() {
  const inventory = createMemoryInventory(PRODUCTS, STOCK);
  const context: AvailabilityContext = {
    catalogue: inventory.list(),
    terms: (sku) => SUPPLY.find((terms) => terms.sku === sku),
    substitutes: (sku) => SUBSTITUTES[sku] ?? [],
    today: TODAY,
  };
  const item = (sku: string): StockItem => {
    const found = inventory.get(sku);
    if (!found) throw new Error(`fixture has ${sku}`);
    return found;
  };
  const check = (words: string, quantity?: number) => checkAvailability(inventory.resolve(words, 5), quantity, context);
  return { inventory, context, item, check };
}

describe("dates and quantities", () => {
  test("a supplier quantity is rounded up to the multiple", () => {
    expect(roundUpTo(1, 5)).toBe(5);
    expect(roundUpTo(5, 5)).toBe(5);
    expect(roundUpTo(6, 5)).toBe(10);
    expect(roundUpTo(7, 1)).toBe(7);
  });

  test("totals are exact in grosze", () => {
    expect(totalFor(3, 18.9)).toBe(56.7);
    expect(totalFor(10, 0.1)).toBe(1);
    expect(totalFor(7, 20.4)).toBe(142.8);
  });
});

describe("order options", () => {
  test("a planned delivery that brings enough comes first, net of reservations the count does not cover", () => {
    const { item } = setup();
    // PAP-A4: 60 reserved units are not on the shelf, so the delivery of 100 leaves 40 to promise. It
    // arrives on Monday 21 December and ships from Tuesday, once received.
    expect(orderOptionFor(item("PAP-A4"), SUPPLY[4], 40, TODAY)).toEqual({
      quantity: 40,
      source: "planned_restock",
      expectedDate: "2026-12-22",
    });
    // Two working days to arrive (Monday 21), shipped the day after.
    expect(orderOptionFor(item("PAP-A4"), SUPPLY[4], 41, TODAY)).toEqual({
      quantity: 45,
      source: "supplier_order",
      expectedDate: "2026-12-22",
    });
  });

  test("a delivery arriving today, or already overdue, ships from the next working day, never today", () => {
    const { item } = setup();
    for (const date of ["2026-12-10", TODAY]) {
      const due = { ...item("TON-CYN"), restock: { date, quantity: 30 } };
      expect(orderOptionFor(due, SUPPLY[2], 5, TODAY)?.expectedDate).toBe("2026-12-18");
    }
  });

  test("a supplier order rounds up to the multiple and counts working days", () => {
    const { item } = setup();
    expect(orderOptionFor(item("TON-BLX"), SUPPLY[1], 3, TODAY)).toEqual({
      quantity: 4,
      source: "supplier_order",
      expectedDate: "2026-12-23",
    });
  });

  test("a product that is not orderable and has no delivery has no option", () => {
    const { item } = setup();
    expect(orderOptionFor(item("PAP-EOL"), SUPPLY[6], 1, TODAY)).toBeUndefined();
    expect(orderOptionFor(item("TON-BLK"), undefined, 1, TODAY)).toBeUndefined();
  });
});

describe("assessing one product", () => {
  test("available: stock covers the quantity, with net and gross totals and the dates", () => {
    const { check } = setup();
    expect(check("PAP-A3", 30)).toEqual({
      status: "available",
      requestedQuantity: 30,
      product: expect.objectContaining({ sku: "PAP-A3", available: 300, unitPrice: 38.9, unitPriceGross: 47.85 }),
      availableNow: 300,
      total: 1167,
      totalGross: 1435.41,
      vatRate: 0.23,
      shipDate: TODAY,
      deliveryDate: "2026-12-18",
    });
  });

  test("on a holiday, stock ships on the next working day", () => {
    const { check, context } = setup();
    const result = checkAvailability(setup().inventory.resolve("PAP-A3", 5), 1, { ...context, today: "2026-12-24" });
    expect(result).toMatchObject({ shipDate: "2026-12-28", deliveryDate: "2026-12-29" });
    expect(check("PAP-A3", 1).shipDate).toBe(TODAY);
  });

  test("partial with a supplier order", () => {
    const { check } = setup();
    expect(check("TON-BLK", 15)).toEqual({
      status: "partial",
      requestedQuantity: 15,
      product: expect.objectContaining({ sku: "TON-BLK", available: 10 }),
      availableNow: 10,
      missing: 5,
      total: 2835,
      totalGross: 3487.05,
      vatRate: 0.23,
      // Five working days from Thursday 17 December skip 24 to 27 December: it arrives on Monday 28 and ships on Tuesday 29.
      shipDate: "2026-12-29",
      deliveryDate: "2026-12-30",
      orderOption: { quantity: 5, source: "supplier_order", expectedDate: "2026-12-29" },
      alternatives: [],
    });
  });

  test("out of stock with a planned delivery", () => {
    const { check } = setup();
    expect(check("toner cyan", 12)).toMatchObject({
      status: "out_of_stock",
      availableNow: 0,
      missing: 12,
      total: 2628,
      orderOption: { quantity: 12, source: "planned_restock", expectedDate: "2026-12-23" },
      shipDate: "2026-12-23",
      product: { restock: { date: "2026-12-23", quantity: 30 } },
    });
  });

  test("partial with nothing to bring in: no option and no total", () => {
    const { check } = setup();
    const result = check("PAP-EOL", 10);
    expect(result).toMatchObject({ status: "partial", availableNow: 4, missing: 6, alternatives: [] });
    expect(result.orderOption).toBeUndefined();
    expect(result.total).toBeUndefined();
    expect(result.totalGross).toBeUndefined();
    expect(result.shipDate).toBeUndefined();
    expect(result.deliveryDate).toBeUndefined();
  });

  test("out of stock offers alternatives that cover the quantity", () => {
    const { check } = setup();
    expect(check("PAP-A4", 3)).toMatchObject({
      status: "out_of_stock",
      alternatives: [{ sku: "PAP-R80", available: 500 }],
    });
  });

  test("without a quantity: available or out of stock, no total", () => {
    const { check } = setup();
    expect(check("TON-BLK")).toEqual({
      status: "available",
      product: expect.objectContaining({ sku: "TON-BLK" }),
      availableNow: 10,
    });
    expect(check("TON-CYN")).toMatchObject({ status: "out_of_stock", availableNow: 0 });
    expect(check("TON-CYN").total).toBeUndefined();
  });

  test("alternatives are the listed substitutes that cover the whole quantity, in the listed order", () => {
    const { item, context } = setup();
    const skus = (sku: string, quantity: number, list: string[]) =>
      alternativesFor(item(sku), quantity, context, list).map((alt) => alt.sku);
    expect(skus("TON-BLX", 5, ["TON-BLK"])).toEqual(["TON-BLK"]);
    expect(skus("TON-BLX", 11, ["TON-BLK"])).toEqual([]);
    expect(skus("PAP-A4", 1, ["NOPE-1", "PAP-A4", "PAP-A3", "PAP-R80"])).toEqual(["PAP-A3", "PAP-R80"]);
    expect(skus("PAP-A4", 1, ["PAP-R80", "PAP-A3"])).toEqual(["PAP-R80", "PAP-A3"]);
    expect(skus("TON-CYN", 1, [])).toEqual([]);
  });

  test("at most three alternatives", () => {
    const { item, context } = setup();
    expect(alternativesFor(item("PAP-A4"), 1, context, ["PAP-R80", "PAP-A3", "PAP-EOL", "TON-DRM"])).toHaveLength(3);
  });

  test("a product without substitutes gets no alternatives, whatever else is in its category", () => {
    const { check } = setup();
    expect(check("toner cyan", 12).alternatives).toEqual([]);
  });
});

describe("working days", () => {
  test("Easter Sunday is computed", () => {
    expect(easterSunday(2024)).toBe("2024-03-31");
    expect(easterSunday(2026)).toBe("2026-04-05");
    expect(easterSunday(2027)).toBe("2027-03-28");
    expect(easterSunday(2038)).toBe("2038-04-25");
  });

  test("Polish public holidays include the fixed dates, Easter Monday and Corpus Christi", () => {
    const holidays = polishHolidays(2027);
    for (const day of ["2027-01-01", "2027-01-06", "2027-03-29", "2027-05-01", "2027-05-03", "2027-05-27", "2027-08-15", "2027-11-01", "2027-11-11", "2027-12-24", "2027-12-25", "2027-12-26"]) {
      expect(holidays.has(day)).toBe(true);
    }
    expect(holidays.size).toBe(12);
    expect(polishHolidays(2024).has("2024-12-24")).toBe(false);
  });

  test("around Christmas 2026 and New Year", () => {
    expect(addWorkingDays("2026-12-17", 1)).toBe("2026-12-18");
    expect(addWorkingDays("2026-12-17", 2)).toBe("2026-12-21");
    expect(addWorkingDays("2026-12-17", 4)).toBe("2026-12-23");
    expect(addWorkingDays("2026-12-17", 5)).toBe("2026-12-28");
    expect(addWorkingDays("2026-12-23", 1)).toBe("2026-12-28");
    expect(addWorkingDays("2026-12-30", 2)).toBe("2027-01-04");
    expect(addWorkingDays("2027-01-05", 1)).toBe("2027-01-07");
    expect(addWorkingDays("2026-12-17", 0)).toBe("2026-12-17");
    expect(nextWorkingDay("2026-12-24")).toBe("2026-12-28");
    expect(nextWorkingDay("2026-12-23")).toBe("2026-12-23");
  });

  test("around Easter and Corpus Christi 2027", () => {
    expect(addWorkingDays("2027-03-26", 1)).toBe("2027-03-30");
    expect(addWorkingDays("2027-05-26", 1)).toBe("2027-05-28");
    expect(isWorkingDay("2027-03-29")).toBe(false);
    expect(isWorkingDay("2027-05-27")).toBe(false);
    expect(isWorkingDay("2027-03-30")).toBe(true);
  });

  test("no date from a whole year of lead times falls on a weekend or a holiday", () => {
    for (let time = Date.UTC(2026, 11, 1); time <= Date.UTC(2027, 11, 31); time += 24 * 60 * 60 * 1000) {
      const day = new Date(time).toISOString().slice(0, 10);
      for (let lead = 1; lead <= 10; lead += 1) expect(isWorkingDay(addWorkingDays(day, lead))).toBe(true);
    }
  });

  test("a planned delivery on a holiday is promised for the next working day", () => {
    const { item } = setup();
    const christmas = { ...item("TON-CYN"), restock: { date: "2026-12-25", quantity: 30 } };
    expect(orderOptionFor(christmas, SUPPLY[2], 5, TODAY)?.expectedDate).toBe("2026-12-28");
  });
});

describe("the catalogue item a customer sees", () => {
  test("carries the gross price and, for packs, the pieces in one", () => {
    const item = (unitPl: string) => toCatalogueItem({ ...setup().item("PAP-A3"), unitPl }, TODAY);
    expect(item("pudełko (50 szt.)").piecesPerUnit).toBe(50);
    expect(item("opakowanie (10 x 1000 szt.)").piecesPerUnit).toBe(10000);
    expect(item("opakowanie (6 rolek)").piecesPerUnit).toBe(6);
    expect(item("opakowanie (50 ark.)").piecesPerUnit).toBe(50);
    expect(item("ryza (500 ark.)")).not.toHaveProperty("piecesPerUnit");
    expect(item("blok (20 ark.)")).not.toHaveProperty("piecesPerUnit");
    expect(item("szt.")).not.toHaveProperty("piecesPerUnit");
    expect(item("komplet")).not.toHaveProperty("piecesPerUnit");
    expect(item("szt.").unitPriceGross).toBe(47.85);
  });

  test("VAT is 23% on the net amount, rounded once to the grosz", () => {
    expect(VAT_RATE).toBe(0.23);
    expect(grossTotal(18.9)).toBe(23.25);
    expect(grossTotal(567)).toBe(697.41);
    expect(grossTotal(0.01)).toBe(0.01);
  });

  test("a planned delivery shows the first working day it can ship, not the day it arrives", () => {
    const { item } = setup();
    const christmas = { ...item("TON-CYN"), restock: { date: "2026-12-24", quantity: 30 } };
    expect(toCatalogueItem(christmas, TODAY).restock).toEqual({ date: "2026-12-28", quantity: 30 });
  });
});

describe("resolving the product words", () => {
  test("a variant that does not exist is not found, with what there is of that kind", () => {
    const { check } = setup();
    const result = check("papier A5", 2);
    expect(result.status).toBe("not_found");
    expect(result.requestedQuantity).toBe(2);
    expect(result.candidates?.map((item) => item.sku)).toEqual(["PAP-A4", "PAP-A3", "PAP-EOL", "PAP-R80"]);
    expect(check("toner zielony").candidates?.map((item) => item.sku)).toEqual(["TON-BLK", "TON-BLX", "TON-CYN"]);
  });

  test("not found", () => {
    const { check } = setup();
    expect(check("wózek widłowy", 3)).toEqual({ status: "not_found", requestedQuantity: 3 });
  });

  test("ambiguous when the words fit several products and none leads by a name word", () => {
    const { check } = setup();
    const result = check("tonera czarnego", 5);
    expect(result.status).toBe("ambiguous");
    expect(result.requestedQuantity).toBe(5);
    expect(result.candidates?.map((item) => item.sku)).toEqual(["TON-BLK", "TON-BLX"]);
    expect(check("papier ksero").candidates?.map((item) => item.sku)).toEqual(["PAP-A4", "PAP-A3"]);
  });

  test("a clear winner matches more of the words, or leads by at least one name word", () => {
    const { check } = setup();
    // More words matched: only one toner is "wysokowydajny".
    expect(check("toner czarny wysokowydajny", 1).product?.sku).toBe("TON-BLX");
    // Same words matched, but the keyword phrase "papier a4" adds one name word over A3's "papier".
    expect(check("papier a4", 1).product?.sku).toBe("PAP-A4");
    // A format the other products do not have.
    expect(check("papier A3", 1).product?.sku).toBe("PAP-A3");
  });

  test("a SKU always resolves, whatever the other words", () => {
    const { check } = setup();
    expect(check("czy macie ton-blx?", 1).product?.sku).toBe("TON-BLX");
    expect(check("TON-BLK albo TON-BLX", 1)).toMatchObject({ status: "ambiguous" });
  });
});

test("the result never carries warehouse internals", () => {
  const { check } = setup();
  const json = JSON.stringify([check("PAP-A4", 50), check("PAP-A4", 500), check("toner", 1), check("PAP-EOL", 10)]);
  expect(json).not.toMatch(/onHand|reserved|shortfall|lastCountedAt/);
});

test("assessAvailability works on the item directly", () => {
  const { item, context } = setup();
  expect(assessAvailability(item("PAP-A4"), 1, context)).toMatchObject({
    status: "out_of_stock",
    orderOption: { source: "planned_restock", quantity: 1 },
  });
});
