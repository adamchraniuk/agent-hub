import type { Customer, Order, Product, StockRecord, SupplyTerms } from "../../../shared/types.ts";
import {
  createMemoryCustomers,
  createMemoryInventory,
  createMemoryOrderRequests,
  createMemoryOrders,
  createMemorySupply,
  inMemory,
  type RandomBytes,
} from "../backoffice/memory.ts";
import { createMemoryPurchasePatterns } from "../backoffice/patterns.ts";
import type { AgentDeps } from "./tools.ts";

export const PRODUCTS: Product[] = [
  {
    sku: "PAP-A4-080",
    name: "Copy paper A4 80 g, white",
    namePl: "Papier ksero A4 80 g, biały",
    keywords: ["papier a4", "ryza", "printer paper"],
    category: "Paper",
    unit: "ream of 500",
    unitPl: "ryza (500 ark.)",
    unitPrice: 18.9,
  },
  {
    sku: "PAP-A3-080",
    name: "Copy paper A3 80 g, white",
    namePl: "Papier ksero A3 80 g, biały",
    keywords: ["ryza"],
    category: "Paper",
    unit: "ream of 500",
    unitPl: "ryza (500 ark.)",
    unitPrice: 38.9,
  },
  {
    sku: "WRI-BP-BLU",
    name: "Ballpoint pen, blue",
    namePl: "Długopis, niebieski",
    keywords: ["długopisy", "pen"],
    category: "Writing",
    unit: "box of 50",
    unitPl: "pudełko (50 szt.)",
    unitPrice: 39,
  },
  {
    sku: "TON-LJ-BLK",
    name: "Laser toner cartridge, black",
    namePl: "Toner laserowy, czarny",
    keywords: ["toner", "toner czarny"],
    category: "Toner and ink",
    unit: "piece",
    unitPl: "szt.",
    unitPrice: 189,
  },
];

export const STOCK: StockRecord[] = [
  { sku: "PAP-A4-080", onHand: 120, reserved: 180, lastCountedAt: "2026-08-03" },
  { sku: "PAP-A3-080", onHand: 50, reserved: 10, lastCountedAt: "2026-11-30" },
  { sku: "WRI-BP-BLU", onHand: 30, reserved: 5, lastCountedAt: "2026-12-01" },
  { sku: "TON-LJ-BLK", onHand: 0, reserved: 0, lastCountedAt: "2026-12-01", restock: { date: "2026-12-22", quantity: 30 } },
];

export const SUPPLY: SupplyTerms[] = [
  { sku: "PAP-A4-080", orderable: true, leadTimeDays: 3, orderMultiple: 5 },
  { sku: "PAP-A3-080", orderable: true, leadTimeDays: 5, orderMultiple: 5 },
  { sku: "WRI-BP-BLU", orderable: false, leadTimeDays: 4, orderMultiple: 10 },
  { sku: "TON-LJ-BLK", orderable: true, leadTimeDays: 7, orderMultiple: 1 },
];

function customer(id: string, company: string, city: string, address?: Customer["address"]): Customer {
  return {
    id,
    company,
    taxId: `00${id.slice(-4)}0000`,
    city,
    ...(address && { address }),
    contact: { name: "Anna Zielny", email: `office@${id.toLowerCase()}.example.com`, phone: "+48 555 010 100" },
    customerSince: "2020-01-01",
  };
}

export const CUSTOMERS: Customer[] = [
  customer("CUS-0001", "Baltic Print Sp. z o.o.", "Gdańsk", { street: "ul. Grunwaldzka 82", postalCode: "80-244" }),
  // No address on file, as on an account created in the chat.
  customer("CUS-0002", "Baltic Print Services", "Gdynia"),
  customer("CUS-0003", "Copperline Law Partners", "Warszawa", { street: "ul. Mokotowska 15", postalCode: "00-640" }),
];

function order(number: number, customerId: string, placedAt: string, withSkus: string[] = []): Order {
  return {
    id: `ORD-${String(number).padStart(4, "0")}`,
    customerId,
    placedAt,
    status: "delivered",
    lines: [
      { sku: "PAP-A4-080", name: "Copy paper A4 80 g, white", quantity: 2, unitPrice: 18.9 },
      ...withSkus.map((sku) => ({ sku, name: sku, quantity: 1, unitPrice: 10 })),
    ],
    total: 37.8 + withSkus.length * 10,
  };
}

export const ORDERS: Order[] = [
  ...Array.from({ length: 12 }, (_, index) => order(index + 1, "CUS-0001", `2026-${String(index + 1).padStart(2, "0")}-10`)),
  order(13, "CUS-0002", "2026-10-05"),
];

function archived(count: number, firstNumber: number, customerId: string, withSkus: string[]): Order[] {
  return Array.from({ length: count }, (_, index) => order(firstNumber + index, customerId, "2025-06-10", withSkus));
}

function a3WithPens(number: number, placedAt: string): Order {
  return {
    id: `ORD-${String(number).padStart(4, "0")}`,
    customerId: "CUS-0003",
    placedAt,
    status: "delivered",
    lines: [
      { sku: "PAP-A3-080", name: "Copy paper A3 80 g, white", quantity: 5, unitPrice: 38.9 },
      { sku: "WRI-BP-BLU", name: "Ballpoint pen, blue", quantity: 2, unitPrice: 39 },
    ],
    total: 272.5,
  };
}

// With ORDERS, A4 paper is on 22 orders: 6 of them with pens, 5 with toner; toner is the habit of CUS-0002 only.
// A3 paper is on 2 orders, both CUS-0003's with pens: their own habit, too few buyers to be a general one.
export const ORDER_ARCHIVE: Order[] = [
  ...archived(4, 101, "CUS-0001", ["WRI-BP-BLU"]),
  ...archived(3, 105, "CUS-0002", ["TON-LJ-BLK"]),
  ...archived(2, 108, "CUS-0003", ["WRI-BP-BLU", "TON-LJ-BLK"]),
  a3WithPens(110, "2025-09-15"),
  a3WithPens(111, "2025-11-17"),
];

/** Request ids are random in the app; tests number them OR-AAAAAA, OR-AAAAAB, … so expectations stay readable. */
export function countingBytes(): RandomBytes {
  let next = 0;
  return (count) => {
    const bytes = new Uint8Array(count);
    for (let index = count - 1, value = next++; index >= 0; index -= 1, value = Math.floor(value / 32)) bytes[index] = value % 32;
    return bytes;
  };
}

// A Tuesday, so lead times in working days cross one weekend in a week.
export const COUNT_DAY = new Date("2026-12-15T09:30:00Z");

export function createDeps(): AgentDeps {
  return inMemory({
    inventory: createMemoryInventory(PRODUCTS, STOCK, () => COUNT_DAY),
    customers: createMemoryCustomers(CUSTOMERS),
    orders: createMemoryOrders(ORDERS),
    // Three accounts in all, so a habit shared by two of them already counts as general here.
    patterns: createMemoryPurchasePatterns([...ORDERS, ...ORDER_ARCHIVE], { minCustomers: 2 }),
    supply: createMemorySupply(SUPPLY),
    orderRequests: createMemoryOrderRequests(countingBytes()),
  });
}
