import { expect, test } from "bun:test";
import type { Customer, Order, Product, StockRecord } from "../../../shared/types.ts";
import { createMemoryCustomers, createMemoryInventory, createMemoryOrders, createMemorySupply } from "./memory.ts";

function product(sku: string, name: string, namePl: string, keywords: string[], category: string, unit: string, unitPrice: number): Product {
  return { sku, name, namePl, keywords, category, unit, unitPl: unit, unitPrice };
}

const PRODUCTS: Product[] = [
  product("PAP-A4-080", "Copy paper A4 80 g, white", "Papier ksero A4 80 g, biały", ["papier a4", "paper"], "Paper", "ream of 500", 18.9),
  product("PAP-A3-080", "Copy paper A3 80 g, white", "Papier ksero A3 80 g, biały", ["paper"], "Paper", "ream of 500", 38.9),
  product("TON-LJ-BLK", "Laser toner cartridge, black", "Toner laserowy, czarny", ["toner"], "Toner and ink", "piece", 189),
  product("INK-IJ-BLK", "Inkjet ink cartridge, black", "Tusz do drukarki atramentowej, czarny", ["tusz"], "Toner and ink", "piece", 64.9),
  product("ENV-C5-WHT", "Envelope C5, white", "Koperty C5, białe", ["koperta", "envelope"], "Envelopes and mailing", "box of 500", 49),
  product("WRI-BP-BLU", "Ballpoint pen, blue", "Długopis, niebieski", ["pen"], "Writing", "box of 50", 39),
];

const STOCK: StockRecord[] = [
  { sku: "PAP-A4-080", onHand: 120, reserved: 180, lastCountedAt: "2026-11-30" },
  { sku: "PAP-A3-080", onHand: 50, reserved: 10, lastCountedAt: "2026-11-30" },
  { sku: "TON-LJ-BLK", onHand: 0, reserved: 0, lastCountedAt: "2026-12-01", restock: { date: "2026-12-22", quantity: 30 } },
  { sku: "INK-IJ-BLK", onHand: 8, reserved: 8, lastCountedAt: "2026-12-01" },
  { sku: "ENV-C5-WHT", onHand: 40, reserved: 0, lastCountedAt: "2026-12-01" },
  { sku: "WRI-BP-BLU", onHand: 30, reserved: 5, lastCountedAt: "2026-12-01" },
];

const NOW = () => new Date("2026-12-15T09:30:00Z");

function customer(id: string, company: string, city: string, taxId: string, email: string, phone: string): Customer {
  return { id, company, taxId, city, contact: { name: "Anna Zielny", email, phone }, customerSince: "2020-01-01" };
}

const CUSTOMERS: Customer[] = [
  customer("CUS-0001", "Baltic Print Sp. z o.o.", "Gdańsk", "0012345678", "anna.zielny@baltic-print.example.com", "+48 555 010 100"),
  customer("CUS-0002", "Baltic Print Services", "Gdynia", "0087654321", "office@baltic-print-services.example.com", "+48 555 010 101"),
  customer("CUS-0003", "Copperline Law Partners", "Warszawa", "0055500011", "desk@copperline.example.com", "+48 555 010 102"),
];

function order(id: string, customerId: string, placedAt: string): Order {
  return {
    id,
    customerId,
    placedAt,
    status: "delivered",
    lines: [{ sku: "PAP-A4-080", name: "Copy paper A4 80 g, white", quantity: 2, unitPrice: 18.9 }],
    total: 37.8,
  };
}

test("available never goes below zero and shortfall shows what the count does not cover", () => {
  const inventory = createMemoryInventory(PRODUCTS, STOCK);

  expect(inventory.get("PAP-A4-080")).toMatchObject({ available: 0, shortfall: 60, name: "Copy paper A4 80 g, white" });
  expect(inventory.get("PAP-A3-080")).toMatchObject({ available: 40, shortfall: 0 });
  expect(inventory.get("INK-IJ-BLK")).toMatchObject({ available: 0, shortfall: 0 });
  expect(inventory.get("TON-LJ-BLK")?.restock).toEqual({ date: "2026-12-22", quantity: 30 });
  expect(inventory.get("pap-a3-080")?.sku).toBe("PAP-A3-080");
  expect(inventory.get("NOPE-1")).toBeUndefined();
  expect(inventory.list()).toHaveLength(PRODUCTS.length);
});

test("a product without a stock record is rejected up front", () => {
  expect(() => createMemoryInventory(PRODUCTS, STOCK.slice(1))).toThrow("PAP-A4-080");
});

test("an exact SKU returns only that product, whatever the letter case", () => {
  const inventory = createMemoryInventory(PRODUCTS, STOCK);
  expect(inventory.search("pap-a3-080", 5).map((item) => item.sku)).toEqual(["PAP-A3-080"]);
});

test("a SKU inside a sentence comes first, followed by word matches", () => {
  const inventory = createMemoryInventory(PRODUCTS, STOCK);
  const skus = inventory.search("Do we have INK-IJ-BLK or any toner?", 5).map((item) => item.sku);
  expect(skus).toEqual(["INK-IJ-BLK", "TON-LJ-BLK"]);
});

test("search finds products by what they are, across English and Polish word endings", () => {
  const inventory = createMemoryInventory(PRODUCTS, STOCK);
  const skus = (query: string) => inventory.search(query, 5).map((item) => item.sku);

  // An ink cartridge is black but not a toner.
  expect(skus("black toners")).toEqual(["TON-LJ-BLK"]);
  expect(skus("tonera czarnego")).toEqual(["TON-LJ-BLK"]);
  expect(skus("envelopes")).toEqual(["ENV-C5-WHT"]);
  expect(skus("kopert")).toEqual(["ENV-C5-WHT"]);
  expect(skus("pens")).toEqual(["WRI-BP-BLU"]);
  expect(skus("długopisów")).toEqual(["WRI-BP-BLU"]);
  expect(skus("A3 paper")).toEqual(["PAP-A3-080"]);
  expect(skus("ryzy papieru A3")).toEqual(["PAP-A3-080"]);
  expect(skus("papier")).toEqual(["PAP-A4-080", "PAP-A3-080"]);
  expect(inventory.search("paper", 1)).toHaveLength(1);
  // No A5 paper: the papers there are, as for a customer who asked for the wrong size.
  expect(skus("papier A5")).toEqual(["PAP-A4-080", "PAP-A3-080"]);
  expect(skus("forklift")).toEqual([]);
  expect(skus("")).toEqual([]);
});

test("resolve returns one product, candidates or nothing", () => {
  const inventory = createMemoryInventory(PRODUCTS, STOCK);

  expect(inventory.resolve("papier a4", 5)).toMatchObject({ kind: "found", item: { sku: "PAP-A4-080", available: 0 } });
  expect(inventory.resolve("ryza papieru", 5)).toMatchObject({
    kind: "ambiguous",
    candidates: [{ sku: "PAP-A4-080" }, { sku: "PAP-A3-080" }],
  });
  expect(inventory.resolve("ryza papieru", 1)).toMatchObject({ kind: "ambiguous", candidates: [{ sku: "PAP-A4-080" }] });
  expect(inventory.resolve("wózek", 5)).toEqual({ kind: "none", candidates: [] });
});

test("a repeated request for the same SKU keeps one open request", () => {
  const inventory = createMemoryInventory(PRODUCTS, STOCK, NOW);

  const first = inventory.requestUpdate("PAP-A4-080", "Reserved exceeds the count");
  const second = inventory.requestUpdate("pap-a4-080", "Asked again");
  const other = inventory.requestUpdate("TON-LJ-BLK", "Customer wants 10");

  expect(first).toEqual({
    id: "SR-001",
    sku: "PAP-A4-080",
    productName: "Copy paper A4 80 g, white",
    reason: "Reserved exceeds the count",
    status: "open",
    createdAt: "2026-12-15T09:30:00.000Z",
  });
  expect(second).toEqual(first);
  expect(other.id).toBe("SR-002");
  expect(inventory.listRequests()).toHaveLength(2);
  expect(() => inventory.requestUpdate("NOPE-1", "?")).toThrow("Unknown SKU NOPE-1");
});

test("resolving a request replaces the count and keeps reservations", () => {
  const inventory = createMemoryInventory(PRODUCTS, STOCK, NOW);
  const request = inventory.requestUpdate("PAP-A4-080", "Reserved exceeds the count");

  const resolved = inventory.resolveRequest(request.id, 200);

  expect(resolved.status).toBe("resolved");
  expect(resolved.resolution).toEqual({
    previousOnHand: 120,
    countedOnHand: 200,
    resolvedAt: "2026-12-15T09:30:00.000Z",
  });
  expect(inventory.get("PAP-A4-080")).toMatchObject({
    onHand: 200,
    reserved: 180,
    available: 20,
    shortfall: 0,
    lastCountedAt: "2026-12-15",
  });
});

test("resolving twice changes nothing", () => {
  const inventory = createMemoryInventory(PRODUCTS, STOCK, NOW);
  const request = inventory.requestUpdate("PAP-A4-080", "Recount");
  const resolved = inventory.resolveRequest(request.id, 200);

  const again = inventory.resolveRequest(request.id, 5);

  expect(again).toEqual(resolved);
  expect(inventory.get("PAP-A4-080")?.onHand).toBe(200);
});

test("a new request can be opened once the previous one is resolved", () => {
  const inventory = createMemoryInventory(PRODUCTS, STOCK, NOW);
  const first = inventory.requestUpdate("PAP-A4-080", "Recount");
  inventory.resolveRequest(first.id, 200);

  const second = inventory.requestUpdate("PAP-A4-080", "Looks off again");

  expect(second.id).toBe("SR-002");
  expect(second.status).toBe("open");
  expect(inventory.listRequests().map((item) => item.status)).toEqual(["resolved", "open"]);
});

test("a count must be a whole number of zero or more", () => {
  const inventory = createMemoryInventory(PRODUCTS, STOCK, NOW);
  const request = inventory.requestUpdate("PAP-A4-080", "Recount");

  expect(() => inventory.resolveRequest(request.id, -1)).toThrow();
  expect(() => inventory.resolveRequest(request.id, 2.5)).toThrow();
  expect(() => inventory.resolveRequest(request.id, Number.NaN)).toThrow();
  expect(() => inventory.resolveRequest("SR-999", 1)).toThrow("Unknown stock request SR-999");
  expect(inventory.get("PAP-A4-080")?.onHand).toBe(120);
  expect(inventory.listRequests()[0]?.status).toBe("open");

  expect(inventory.resolveRequest(request.id, 0).resolution?.countedOnHand).toBe(0);
});

test("inventory hands out copies and does not touch its seed", () => {
  const stock = structuredClone(STOCK);
  const inventory = createMemoryInventory(PRODUCTS, stock, NOW);

  const item = inventory.get("TON-LJ-BLK");
  if (!item?.restock) throw new Error("fixture has a restock");
  item.onHand = 999;
  item.restock.quantity = 999;
  const listed = inventory.list()[0];
  if (listed) listed.reserved = 999;
  const searched = inventory.search("toner", 1)[0];
  if (searched) searched.name = "changed";
  const request = inventory.requestUpdate("TON-LJ-BLK", "Recount");
  request.status = "resolved";
  const fromList = inventory.listRequests()[0];
  if (fromList) fromList.reason = "changed";

  expect(inventory.get("TON-LJ-BLK")).toMatchObject({
    onHand: 0,
    name: "Laser toner cartridge, black",
    restock: { date: "2026-12-22", quantity: 30 },
  });
  expect(inventory.get("PAP-A4-080")?.reserved).toBe(180);
  expect(inventory.listRequests()[0]).toMatchObject({ status: "open", reason: "Recount" });

  inventory.resolveRequest(request.id, 7);
  expect(stock).toEqual(STOCK);
});

test("customer search by company name returns every similar name", () => {
  const customers = createMemoryCustomers(CUSTOMERS);

  expect(customers.search("baltic print", 5).map((item) => item.id)).toEqual(["CUS-0001", "CUS-0002"]);
  expect(customers.search("Baltic Print Services", 5).map((item) => item.id)).toEqual(["CUS-0002", "CUS-0001"]);
  expect(customers.search("copperline", 5).map((item) => item.id)).toEqual(["CUS-0003"]);
  expect(customers.search("baltic", 1)).toHaveLength(1);
  expect(customers.search("Sp. z o.o.", 5)).toEqual([]);
  expect(customers.search("unknown company", 5)).toEqual([]);
});

test("customer search by tax id, e-mail and phone ignores spaces, dashes and case", () => {
  const customers = createMemoryCustomers(CUSTOMERS);
  const ids = (query: string) => customers.search(query, 5).map((item) => item.id);

  expect(ids("001-234-56-78")).toEqual(["CUS-0001"]);
  expect(ids("PL 0012345678")).toEqual(["CUS-0001"]);
  expect(ids("Office@Baltic-Print-Services.example.com")).toEqual(["CUS-0002"]);
  expect(ids("+48 555-010-102")).toEqual(["CUS-0003"]);
  expect(ids("555 010 101")).toEqual(["CUS-0002"]);
  expect(ids("0000000000")).toEqual([]);
});

test("contact lookups match the full registered name and return all matching accounts", () => {
  const customers = createMemoryCustomers(CUSTOMERS);
  const found = customers.search("  ANNA   Zielny  ", 5, "contactName");
  expect(found.map(({ id }) => id)).toEqual(["CUS-0001", "CUS-0002", "CUS-0003"]);
  expect(customers.search("Zielny", 5, "contactName")).toEqual([]);
  expect(customers.search("Baltic Print", 5, "contactName")).toEqual([]);
  expect(customers.search("Anna Zielny", 1, "contactName")).toHaveLength(1);
});

test("customers can be listed, as copies", () => {
  const customers = createMemoryCustomers(CUSTOMERS);
  const listed = customers.list();
  expect(listed.map((item) => item.id)).toEqual(["CUS-0001", "CUS-0002", "CUS-0003"]);
  if (listed[0]) listed[0].taxId = "changed";
  expect(customers.get("CUS-0001")?.taxId).toBe("0012345678");
});

test("a new account takes the next number after the highest one, and is found at once", () => {
  const customers = createMemoryCustomers([...CUSTOMERS, { ...CUSTOMERS[0]!, id: "CUS-0041", taxId: "9999999999" }]);
  const added = customers.add({
    company: "Lipowa Studio",
    taxId: "5261040828",
    city: "Kraków",
    contact: { name: "Jan Nowak", email: "jan.nowak@example.com", phone: "" },
    customerSince: "2026-12-15",
    createdFromChat: "2026-12-15T09:30:00.000Z",
  });

  expect(added.id).toBe("CUS-0042");
  expect(customers.get("cus-0042")).toEqual(added);
  expect(customers.search("lipowa", 5).map((item) => item.id)).toEqual(["CUS-0042"]);
  expect(customers.search("526-104-08-28", 5).map((item) => item.id)).toEqual(["CUS-0042"]);
  expect(customers.search("Jan Nowak", 5, "contactName").map((item) => item.id)).toEqual(["CUS-0042"]);
  added.company = "changed";
  expect(customers.get("CUS-0042")?.company).toBe("Lipowa Studio");
  expect(customers.add({ ...added, taxId: "1111111111" }).id).toBe("CUS-0043");
});

test("an account without a tax id or phone is never found by digits", () => {
  const customers = createMemoryCustomers(CUSTOMERS);
  const added = customers.add({
    company: "Lipowa Studio",
    taxId: "",
    city: "Kraków",
    contact: { name: "Jan Nowak", email: "jan.nowak@example.com", phone: "" },
    customerSince: "2026-12-15",
    createdFromChat: "2026-12-15T09:30:00.000Z",
  });
  for (const query of ["", "PL", "0000000000", "PL 526-104-08-28", "123456"]) {
    expect(customers.search(query, 10).map((item) => item.id)).not.toContain(added.id);
  }
  expect(customers.search("lipowa", 10).map((item) => item.id)).toEqual([added.id]);
});

test("two accounts with one id are rejected up front", () => {
  expect(() => createMemoryCustomers([...CUSTOMERS, { ...CUSTOMERS[1]!, id: "cus-0001" }])).toThrow("Two customers have the id cus-0001");
});

test("supply terms are found by SKU in any letter case", () => {
  const supply = createMemorySupply([{ sku: "PAP-A4-080", orderable: true, leadTimeDays: 3, orderMultiple: 5 }]);
  expect(supply.terms("pap-a4-080")).toEqual({ sku: "PAP-A4-080", orderable: true, leadTimeDays: 3, orderMultiple: 5 });
  expect(supply.terms("NOPE-1")).toBeUndefined();
});

test("customers are returned as copies", () => {
  const customers = createMemoryCustomers(CUSTOMERS);

  const found = customers.get("cus-0001");
  if (!found) throw new Error("fixture has CUS-0001");
  found.contact.email = "changed@example.com";
  const hit = customers.search("copperline", 1)[0];
  if (hit) hit.company = "changed";

  expect(customers.get("CUS-0001")?.contact.email).toBe("anna.zielny@baltic-print.example.com");
  expect(customers.get("CUS-0003")?.company).toBe("Copperline Law Partners");
  expect(customers.get("CUS-9999")).toBeUndefined();
});

test("recent orders come newest first, limited, for one customer only", () => {
  const orders = createMemoryOrders([
    order("ORD-10001", "CUS-0001", "2026-09-01T08:00:00.000Z"),
    order("ORD-10002", "CUS-0002", "2026-10-01T08:00:00.000Z"),
    order("ORD-10003", "CUS-0001", "2026-12-01T08:00:00.000Z"),
    order("ORD-10004", "CUS-0001", "2026-11-01T08:00:00.000Z"),
  ]);

  expect(orders.recent("CUS-0001", 2).map((item) => item.id)).toEqual(["ORD-10003", "ORD-10004"]);
  expect(orders.recent("CUS-0001", 10)).toHaveLength(3);
  expect(orders.recent("CUS-0003", 10)).toEqual([]);

  const first = orders.recent("CUS-0001", 1)[0];
  if (first?.lines[0]) first.lines[0].quantity = 999;
  expect(orders.recent("CUS-0001", 1)[0]?.lines[0]?.quantity).toBe(2);
});
