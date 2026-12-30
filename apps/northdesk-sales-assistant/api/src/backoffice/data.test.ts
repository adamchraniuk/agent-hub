import { expect, test } from "bun:test";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { postalCodeFitsCity } from "./postalCodes.ts";
import { CUSTOMERS, ORDER_ARCHIVE, ORDERS, PRODUCTS, STOCK, SUBSTITUTES, SUPPLY } from "../data.ts";
import { fold, isFiller, tokens } from "./catalogueText.ts";
import { createMemoryCustomers, createMemoryInventory, createMemoryOrders } from "./memory.ts";
import { createMemoryPurchasePatterns } from "./patterns.ts";

const always = () => true;

const REFERENCE_DATE = "2026-12-15";
const DAY = 24 * 60 * 60 * 1000;

function daysBeforeReference(date: string): number {
  return (Date.parse(REFERENCE_DATE) - Date.parse(date.slice(0, 10))) / DAY;
}

function expectUnique(values: string[]) {
  expect(new Set(values).size).toBe(values.length);
}

test("ids are unique and follow the agreed formats", () => {
  expectUnique(PRODUCTS.map((product) => product.sku));
  expectUnique(STOCK.map((record) => record.sku));
  expectUnique(CUSTOMERS.map((customer) => customer.id));
  expectUnique(CUSTOMERS.map((customer) => customer.taxId));
  expectUnique(ORDERS.map((order) => order.id));

  for (const product of PRODUCTS) expect(product.sku).toMatch(/^[A-Z]{3}(-[A-Z0-9]+){2}$/);
  for (const customer of CUSTOMERS) expect(customer.id).toMatch(/^CUS-\d{4}$/);
  for (const order of ORDERS) expect(order.id).toMatch(/^ORD-\d{5}$/);
});

test("a customer's tax number has the right check digit and cannot belong to a real company", () => {
  for (const { id, taxId } of CUSTOMERS) {
    expect([id, taxId]).toEqual([id, expect.stringMatching(/^00\d{8}$/)]);
    const sum = [6, 5, 7, 2, 3, 4, 5, 6, 7].reduce((all, weight, at) => all + weight * Number(taxId[at]), 0);
    expect([id, sum % 11]).toEqual([id, Number(taxId[9])]);
  }
});

test("every product has a stock record and a sensible price", () => {
  expect(PRODUCTS.length).toBeGreaterThanOrEqual(55);
  expect(STOCK.map((record) => record.sku).sort()).toEqual(PRODUCTS.map((product) => product.sku).sort());
  expect(new Set(PRODUCTS.map((product) => product.category)).size).toBe(7);

  for (const product of PRODUCTS) {
    expect(product.unitPrice).toBeGreaterThan(0);
    expect(Math.round(product.unitPrice * 100) / 100).toBe(product.unitPrice);
  }
  for (const record of STOCK) {
    expect(Number.isInteger(record.onHand) && record.onHand >= 0).toBe(true);
    expect(Number.isInteger(record.reserved) && record.reserved >= 0).toBe(true);
    expect(record.lastCountedAt).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(daysBeforeReference(record.lastCountedAt)).toBeGreaterThan(0);
    if (record.restock) expect(daysBeforeReference(record.restock.date)).toBeLessThan(0);
  }
});

test("every product has its own Polish name and search words", () => {
  expectUnique(PRODUCTS.map((product) => product.namePl));
  for (const product of PRODUCTS) {
    expect(product.namePl.trim().length).toBeGreaterThan(3);
    expect(product.unitPl.trim().length).toBeGreaterThan(0);
    expect(product.keywords.length).toBeGreaterThanOrEqual(1);
    for (const keyword of product.keywords) {
      expect(keyword).toBe(keyword.trim().toLowerCase());
      // Search ignores request and unit words, so a keyword made of them could never match.
      expect([product.sku, keyword, tokens(keyword).filter(isFiller).map((word) => word.forms[0])]).toEqual([product.sku, keyword, []]);
    }
  }
});

test("supply terms cover every product: most orderable in 2 to 10 working days, a few at end of line", () => {
  expect(SUPPLY.map((terms) => terms.sku).sort()).toEqual(PRODUCTS.map((product) => product.sku).sort());
  for (const terms of SUPPLY) {
    expect(Number.isInteger(terms.leadTimeDays) && terms.leadTimeDays >= 2 && terms.leadTimeDays <= 10).toBe(true);
    expect(Number.isInteger(terms.orderMultiple) && terms.orderMultiple >= 1).toBe(true);
  }
  const endOfLine = SUPPLY.filter((terms) => !terms.orderable);
  expect(endOfLine.length).toBeGreaterThanOrEqual(3);
  expect(endOfLine.length).toBeLessThanOrEqual(8);
  const outWithNoWayBack = STOCK.filter(
    (record) => record.onHand === 0 && !record.restock && endOfLine.some((terms) => terms.sku === record.sku),
  );
  expect(outWithNoWayBack.length).toBeGreaterThanOrEqual(1);
});

const COLOUR_WORDS = ["czarn", "bial", "niebiesk", "blekitn", "purpurow", "zolt", "zielon", "brazow", "kolorow", "pastel"];

function colourWords(namePl: string): string[] {
  const words = fold(namePl).split(/[^a-z]+/);
  return COLOUR_WORDS.filter((colour) => words.some((word) => word.includes(colour)));
}

function formatsOf(namePl: string): string[] {
  return fold(namePl).split(/[^a-z0-9]+/).filter((word) => /^([abc]\d|dl)$/.test(word));
}

test("substitutes are real products, at most three, never the product itself", () => {
  const skus = new Set(PRODUCTS.map((product) => product.sku));
  expect(Object.keys(SUBSTITUTES).sort()).toEqual([...skus].sort());
  for (const [sku, list] of Object.entries(SUBSTITUTES)) {
    expect(list.length).toBeLessThanOrEqual(3);
    expect(new Set(list).size).toBe(list.length);
    for (const substitute of list) {
      expect(skus.has(substitute)).toBe(true);
      expect(substitute).not.toBe(sku);
    }
  }
  expect(Object.values(SUBSTITUTES).filter((list) => list.length).length).toBeGreaterThanOrEqual(5);
});

test("no substitute is another colour, format or category of the product", () => {
  const bySku = new Map(PRODUCTS.map((product) => [product.sku, product]));
  for (const [sku, list] of Object.entries(SUBSTITUTES)) {
    const product = bySku.get(sku);
    if (!product) throw new Error(`unknown ${sku}`);
    for (const substitute of list.map((code) => bySku.get(code))) {
      if (!substitute) throw new Error(`unknown substitute of ${sku}`);
      expect([sku, substitute.category]).toEqual([sku, product.category]);
      const [own, other] = [colourWords(product.namePl), colourWords(substitute.namePl)];
      if (own.length && other.length) expect([sku, substitute.sku, other]).toEqual([sku, substitute.sku, own]);
      if (!own.length) expect([sku, substitute.sku, other.filter((word) => word !== "bial")]).toEqual([sku, substitute.sku, []]);
      const [ownFormat, otherFormat] = [formatsOf(product.namePl), formatsOf(substitute.namePl)];
      if (ownFormat.length && otherFormat.length) expect([sku, otherFormat]).toEqual([sku, ownFormat]);
    }
  }
  expect(colourWords("Toner laserowy, czarny")).toEqual(["czarn"]);
  expect(colourWords("Papier kolorowy A4 80 g, mix pastelowy")).toEqual(["kolorow", "pastel"]);
  expect(colourWords("Tusz do drukarki atramentowej, trójkolorowy")).toEqual(["kolorow"]);
});

test("stock contains every edge case at least twice, next to ordinary rows", () => {
  const count = (predicate: (record: (typeof STOCK)[number]) => boolean) => STOCK.filter(predicate).length;

  expect(count((record) => record.onHand === 0 && record.restock !== undefined)).toBeGreaterThanOrEqual(2);
  expect(count((record) => record.onHand === 0 && record.restock === undefined)).toBeGreaterThanOrEqual(2);
  expect(count((record) => record.onHand >= 1 && record.onHand <= 5)).toBeGreaterThanOrEqual(2);
  expect(count((record) => record.reserved > record.onHand)).toBeGreaterThanOrEqual(2);
  expect(count((record) => daysBeforeReference(record.lastCountedAt) > 90)).toBeGreaterThanOrEqual(2);
  expect(
    count(
      (record) =>
        record.onHand > 5 && record.reserved <= record.onHand && daysBeforeReference(record.lastCountedAt) <= 90,
    ),
  ).toBeGreaterThanOrEqual(40);
});

test("customers are clearly fictional and include ambiguous names", () => {
  expect(CUSTOMERS.length).toBeGreaterThanOrEqual(20);
  for (const customer of CUSTOMERS) {
    expect(customer.taxId).toMatch(/^\d{10}$/);
    // CUS-0000 is written by hand; every other address is generated.
    if (customer.id === "CUS-0000") expect(customer.contact.email).toBe("marek.wilk@wilk-consulting.example.com");
    else expect(customer.contact.email).toMatch(/^[a-z0-9.-]+@([a-z0-9-]+\.)?example\.com$/);
    expect(customer.contact.phone).toMatch(/^\+48 555 010 \d{3}$/);
    expect(customer.customerSince < REFERENCE_DATE).toBe(true);
  }
  expectUnique(CUSTOMERS.map((customer) => customer.contact.email));
  expectUnique(CUSTOMERS.map((customer) => customer.contact.phone));

  const customers = createMemoryCustomers(CUSTOMERS);
  expect(customers.search("Baltic Print", 10).length).toBeGreaterThanOrEqual(2);
  expect(customers.search("Nordic Office", 10).length).toBeGreaterThanOrEqual(2);

  const perCity = new Map<string, number>();
  for (const customer of CUSTOMERS) perCity.set(customer.city, (perCity.get(customer.city) ?? 0) + 1);
  expect(Math.max(...perCity.values())).toBeGreaterThanOrEqual(2);
});

test("orders reference real customers and products, and their totals add up", () => {
  const customerIds = new Set(CUSTOMERS.map((customer) => customer.id));
  const products = new Map(PRODUCTS.map((product) => [product.sku, product]));

  expect(ORDERS.length).toBeGreaterThanOrEqual(100);
  for (const order of ORDERS) {
    expect(customerIds.has(order.customerId)).toBe(true);
    expect(order.lines.length).toBeGreaterThanOrEqual(1);
    expect(order.lines.length).toBeLessThanOrEqual(6);
    expectUnique(order.lines.map((line) => line.sku));

    let grosze = 0;
    for (const line of order.lines) {
      const product = products.get(line.sku);
      expect(product).toBeDefined();
      expect(line.name).toBe(product?.name ?? "");
      expect(line.unitPrice).toBe(product?.unitPrice ?? -1);
      expect(Number.isInteger(line.quantity) && line.quantity > 0).toBe(true);
      grosze += line.quantity * Math.round(line.unitPrice * 100);
    }
    expect(order.total).toBe(grosze / 100);

    const age = daysBeforeReference(order.placedAt);
    expect(age).toBeGreaterThan(0);
    expect(age).toBeLessThanOrEqual(184);
  }
});

test("orders cover every status, a busy customer and customers with no history", () => {
  expect(new Set(ORDERS.map((order) => order.status))).toEqual(
    new Set(["processing", "packed", "shipped", "delivered", "cancelled"]),
  );

  const orders = createMemoryOrders(ORDERS);
  const counts = CUSTOMERS.map((customer) => orders.recent(customer.id, ORDERS.length).length);
  expect(counts.filter((count) => count === 0).length).toBeGreaterThanOrEqual(3);
  expect(Math.max(...counts)).toBeGreaterThanOrEqual(12);
});

test("the generated catalogue loads into the inventory and answers plain queries", () => {
  const inventory = createMemoryInventory(PRODUCTS, STOCK);

  expect(inventory.list()).toHaveLength(PRODUCTS.length);
  expect(inventory.search("PAP-A4-080", 5).map((item) => item.sku)).toEqual(["PAP-A4-080"]);
  expect(inventory.search("toners", 20).filter((item) => item.name.includes("toner")).length).toBeGreaterThanOrEqual(5);
  expect(inventory.search("A4 copy paper", 1)[0]?.category).toBe("Paper");
});

test("the archive holds older, finished orders with ids of its own", () => {
  expect(ORDER_ARCHIVE.length).toBeGreaterThanOrEqual(350);
  expectUnique([...ORDER_ARCHIVE, ...ORDERS].map((order) => order.id));
  for (const order of ORDER_ARCHIVE) expect(order.id).toMatch(/^ORD-0\d{4}$/);
  expect(ORDER_ARCHIVE.map((order) => order.id)).toEqual(
    [...ORDER_ARCHIVE].sort((a, b) => a.placedAt.localeCompare(b.placedAt)).map((order) => order.id),
  );

  const firstRecent = ORDERS.map((order) => order.placedAt).sort()[0] ?? "";
  for (const order of ORDER_ARCHIVE) {
    expect(order.placedAt < firstRecent).toBe(true);
    expect(daysBeforeReference(order.placedAt)).toBeGreaterThan(183);
    expect(daysBeforeReference(order.placedAt)).toBeLessThanOrEqual(183 + 366);
    expect(["delivered", "cancelled"]).toContain(order.status);
  }
  const cancelled = ORDER_ARCHIVE.filter((order) => order.status === "cancelled").length / ORDER_ARCHIVE.length;
  expect(cancelled).toBeGreaterThan(0.02);
  expect(cancelled).toBeLessThan(0.09);
});

test("archive orders reference real customers and products, and their totals add up", () => {
  const customerIds = new Set(CUSTOMERS.map((customer) => customer.id));
  const products = new Map(PRODUCTS.map((product) => [product.sku, product]));
  const recentBuyers = new Set(ORDERS.map((order) => order.customerId));

  for (const order of ORDER_ARCHIVE) {
    expect(customerIds.has(order.customerId)).toBe(true);
    expect(recentBuyers.has(order.customerId)).toBe(true);
    expect(order.lines.length).toBeGreaterThanOrEqual(1);
    expectUnique(order.lines.map((line) => line.sku));

    let grosze = 0;
    for (const line of order.lines) {
      const product = products.get(line.sku);
      expect(line.name).toBe(product?.name ?? "");
      expect(line.unitPrice).toBe(product?.unitPrice ?? -1);
      expect(Number.isInteger(line.quantity) && line.quantity > 0).toBe(true);
      grosze += line.quantity * Math.round(line.unitPrice * 100);
    }
    expect(order.total).toBe(grosze / 100);
  }
  expect(ORDER_ARCHIVE.some((order) => order.customerId === "CUS-0000")).toBe(true);
});

test("the seeded bundles surface as add-ons and unpaired products return nothing", () => {
  const patterns = createMemoryPurchasePatterns([...ORDERS, ...ORDER_ARCHIVE]);
  const all = (sku: string) => patterns.addOns([sku], { today: "2026-12-17", reorderable: always });
  const top = (sku: string) => all(sku).slice(0, 3).map((item) => item.sku);

  expect(top("PAP-A4-080")[0]).toBe("TON-LJ-BLK");
  expect(top("FIL-LA-A475").sort()).toEqual(["DSK-PCH-30", "FIL-DV-A4", "FIL-PP-100"]);
  expect(top("ENV-DL-WHT")).toContain("ENV-LBL-A4");
  expect(top("EQP-WB-9060")).toContain("WRI-WB-MIX");
  expect(top("EQP-LAM-A4")[0]).toBe("EQP-LMP-A4");
  expect(top("ENV-TAPE-48")[0]).toBe("ENV-BOX-M");

  for (const sku of ["WRI-GEL-BLU", "FIL-AB-080", "EQP-CAL-12", "DSK-SCS-21", "ENV-C4-BRN"]) expect(all(sku)).toEqual([]);
  const unpaired = PRODUCTS.filter((product) => all(product.sku).length === 0);
  expect(unpaired.length).toBeGreaterThanOrEqual(PRODUCTS.length / 3);
  expect(unpaired.length).toBeLessThanOrEqual((PRODUCTS.length * 2) / 3);
});

test("the first customer's own habit ranks ahead of what most copy-paper buyers add", () => {
  const patterns = createMemoryPurchasePatterns([...ORDERS, ...ORDER_ARCHIVE]);

  const own = patterns.addOns(["PAP-A4-080"], { customerId: "CUS-0000", today: "2026-12-17", reorderable: always }).slice(0, 3);

  expect(own.slice(0, 2).map((item) => item.sku).sort()).toEqual(["FIL-LA-A450", "TON-LJ-BLX"]);
  for (const item of own.slice(0, 2)) {
    expect(item.reason).toBe("customer_habit");
    expect(item.customerBoughtTogether).toBeGreaterThanOrEqual(8);
  }
  expect(own[2]).toMatchObject({ sku: "TON-LJ-BLK", reason: "bought_together" });
});

test("every account has an address in its own city", () => {
  for (const customer of CUSTOMERS) {
    expect({ id: customer.id, street: Boolean(customer.address?.street.trim()) }).toEqual({ id: customer.id, street: true });
    expect({ id: customer.id, fits: postalCodeFitsCity(customer.address?.postalCode ?? "", customer.city) }).toEqual({ id: customer.id, fits: true });
  }
});

test("bun run generate-data reproduces every generated file in data/", () => {
  const out = mkdtempSync(join(tmpdir(), "generated-data-"));
  try {
    const script = fileURLToPath(new URL("../../../scripts/generate-data.ts", import.meta.url));
    const run = Bun.spawnSync(["bun", "--no-env-file", script, "--out", out]);
    expect(run.exitCode).toBe(0);
    const files = readdirSync(out).sort();
    expect(files).toContain("customers.json");
    const dataDir = fileURLToPath(new URL("../../../data/", import.meta.url));
    for (const file of files) {
      expect({ file, same: readFileSync(join(out, file), "utf8") === readFileSync(join(dataDir, file), "utf8") }).toEqual({ file, same: true });
    }
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
});
