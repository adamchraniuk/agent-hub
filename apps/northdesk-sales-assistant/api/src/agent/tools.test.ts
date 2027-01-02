import { describe, expect, test } from "bun:test";
import { asSchema } from "ai";
import type { AgentTools, ToolRefusal } from "../../../shared/types.ts";
import {
  createMemoryCustomers,
  createMemoryInventory,
  createMemoryOrderRequests,
  createMemoryOrders,
  createMemorySupply,
  inMemory,
  inventoryInMemory,
} from "../backoffice/memory.ts";
import type { CartridgeHint } from "../backoffice/compatibility.ts";
import { checkAvailability as assessAvailability } from "../backoffice/availability.ts";
import { createMemoryPurchasePatterns } from "../backoffice/patterns.ts";
import { CUSTOMERS, ORDER_ARCHIVE, ORDERS, PRODUCTS, STOCK, SUBSTITUTES, SUPPLY } from "../data.ts";
import { parseRefusal } from "../backoffice/refusal.ts";
import { isWorkingDay } from "../backoffice/workingDays.ts";
import { createDeps } from "./fixtures.ts";
import {
  createTools,
  TOOL_APPROVAL,
  type AgentDeps,
  type SalesTools,
  type ToolCallTrace,
  type ToolName,
} from "./tools.ts";

function run<Name extends ToolName>(
  tools: SalesTools,
  name: Name,
  input: AgentTools[Name]["input"],
): Promise<AgentTools[Name]["output"]> {
  const execute = tools[name].execute as unknown as (
    input: AgentTools[Name]["input"],
    options: { toolCallId: string; messages: []; context: object },
  ) => Promise<AgentTools[Name]["output"]>;
  return execute(input, { toolCallId: crypto.randomUUID(), messages: [], context: {} });
}

// Tuesday.
const TODAY = new Date("2026-12-15T09:30:00Z");

function setup(deps = createDeps()) {
  const traces: ToolCallTrace[] = [];
  return { deps, traces, tools: createTools(deps, (trace) => traces.push(trace), TODAY) };
}

const PROOF_REQUIRED: ToolRefusal = {
  code: "proof_required",
  message: "Nie udało się potwierdzić konta. Proszę podać adres e-mail zarejestrowany na koncie w Northdesk; sam NIP nie wystarcza.",
};

const REQUEST_PROOF_REQUIRED: ToolRefusal = {
  code: "proof_required",
  message:
    "Nie udało się potwierdzić tej prośby. Proszę podać adres e-mail zarejestrowany na koncie w Northdesk albo ten, który podali Państwo przy jej wysyłaniu.",
};

const CONTACT_EMAIL_REQUIRED: ToolRefusal = {
  code: "proof_required",
  message: "Proszę podać adres e-mail, na który możemy się skontaktować w sprawie tego zamówienia.",
};

const CONFIRMATION_REQUIRED: ToolRefusal = {
  code: "confirmation_required",
  message:
    "Nie możemy jeszcze wysłać prośby na to konto. Proszę podać adres e-mail zarejestrowany na koncie w Northdesk albo potwierdzić, że zamawiają Państwo dla tej firmy.",
};

const ACCOUNT_EXISTS: ToolRefusal = {
  code: "account_exists",
  message: "Ta firma ma już konto w Northdesk. Sprawdzimy je i wyślemy prośbę na to konto.",
};

const EMAIL_OF_ANOTHER: ToolRefusal = {
  code: "account_exists",
  message: "Ten adres e-mail jest już zarejestrowany na koncie innej firmy w Northdesk. Proszę podać inny adres e-mail dla nowej firmy albo zamówić na tamto konto.",
};

async function refusal(promise: Promise<unknown>) {
  try {
    await promise;
  } catch (error) {
    return parseRefusal(error instanceof Error ? error.message : String(error));
  }
  throw new Error("expected a refusal");
}

const DELIVERY = { recipient: "Anna Zielny", street: "ul. Lipowa 12/3", postalCode: "70-001", city: "Szczecin" };

// Fixture accounts: tax id 00<last four digits of the id>0000, e-mail office@<id>.example.com.
const PROOF_0001 = "office@cus-0001.example.com";
const PROOF_0002 = "office@cus-0002.example.com";
const PROOF_0003 = " Office@CUS-0003.example.com ";
const TAX_ID_0001 = "PL 00-0001-0000";

test("the chat has exactly the customer tools, and only the tools that write lines wait for approval", () => {
  const { tools } = setup();
  expect(Object.keys(tools).sort()).toEqual([
    "amendOrderRequest",
    "cancelOrderRequest",
    "checkAvailability",
    "findCompatible",
    "findProducts",
    "getRecentOrders",
    "identifyCustomer",
    "requestOrder",
    "suggestAddOns",
  ]);
  expect(Object.keys(TOOL_APPROVAL).sort()).toEqual(["amendOrderRequest", "requestOrder"]);
});

describe("findProducts", () => {
  test("finds products from Polish words and returns catalogue items", async () => {
    const { tools } = setup();
    const { matches } = await run(tools, "findProducts", { query: "ryzy papieru A3" });
    expect(matches[0]).toEqual({
      sku: "PAP-A3-080",
      name: "Copy paper A3 80 g, white",
      namePl: "Papier ksero A3 80 g, biały",
      category: "Paper",
      unit: "ream of 500",
      unitPl: "ryza (500 ark.)",
      unitPrice: 38.9,
      unitPriceGross: 47.85,
      available: 40,
    });
    expect(await run(tools, "findProducts", { query: "zszywacz" })).toEqual({ matches: [] });
  });

  test("asks the inventory for at most five matches", async () => {
    const deps = createDeps();
    const limits: number[] = [];
    const { tools } = setup({
      ...deps,
      inventory: {
        ...deps.inventory,
        stock: async () => {
          const stock = await deps.inventory.stock();
          return { ...stock, search: (query, limit) => (limits.push(limit), stock.search(query, limit)) };
        },
      },
    });
    await run(tools, "findProducts", { query: "papier" });
    expect(limits).toEqual([5]);
  });
});

describe("findCompatible", () => {
  function realTools(cartridgeHint?: CartridgeHint) {
    return createTools(
      inMemory({
        inventory: createMemoryInventory(PRODUCTS, STOCK),
        customers: createMemoryCustomers(CUSTOMERS),
        orders: createMemoryOrders(ORDERS),
        patterns: createMemoryPurchasePatterns([...ORDERS, ...ORDER_ARCHIVE]),
        supply: createMemorySupply(SUPPLY, SUBSTITUTES),
        orderRequests: createMemoryOrderRequests(),
      }),
      undefined,
      new Date("2026-12-17T10:00:00Z"),
      { cartridgeHint },
    );
  }

  test("uses the table in data/compatibility.json and the injected hint only for devices it does not know", async () => {
    const asked: unknown[] = [];
    const tools = realTools(async (device, kind) => (asked.push([device, kind]), { codes: ["TN-2410"] }));
    expect(await run(tools, "findCompatible", { device: "Brother HL-L2350DW", kind: "toner" })).toMatchObject({
      status: "matched",
      products: [{ sku: "TON-LJ-BLK", cartridgeCode: "TN-2410" }, { sku: "TON-LJ-BLX", cartridgeCode: "TN-2420" }],
    });
    expect(await run(tools, "findCompatible", { device: "brother" })).toMatchObject({ status: "device_unknown" });
    expect(await run(tools, "findCompatible", { device: "Brother HL-L9999DW" })).toMatchObject({
      status: "suggested",
      source: "model_hint",
      products: [{ sku: "TON-LJ-BLK" }],
    });
    expect(asked).toEqual([["Brother HL-L9999DW", undefined]]);
  });

  test("checkAvailability flags a toner, ink or drum asked for without a model, code or SKU, and changes nothing else", async () => {
    const tools = realTools();
    const flagged = [
      "toner do drukarki",
      "toner czarny",
      "toner",
      "tusz",
      "bęben",
      "toner hp",
      "toner czarny do brother",
      "toner samsung",
      "toner czarny standardowy",
      "zszywki",
      "zszywki do zszywacza",
      "folia do laminatora",
      "folia do laminowania",
    ];
    const plain = [
      "toner do HL-L2350DW",
      "toner TN-2420",
      "tn 2410",
      "TON-LJ-BLK",
      "ton-lj-blk, 2 szt",
      "toner tk-1160",
      "toner CF259A",
      "tusz do Epson L3250",
      "papier A4",
      "tusz do stempli",
      "segregatory",
      "zszywki 24/6",
      "zszywki 26/6",
      "folia do laminowania A4 80 mikronów",
      "folia A4 125",
      "zszywacz",
      "laminator",
      "etykiety",
    ];
    const inventory = createMemoryInventory(PRODUCTS, STOCK);
    const supply = createMemorySupply(SUPPLY, SUBSTITUTES);
    const context = {
      catalogue: inventory.list(),
      terms: (code: string) => supply.terms(code),
      substitutes: (code: string) => supply.substitutes(code),
      today: "2026-12-17",
    };
    for (const [words, expected] of [...flagged.map((words) => [words, true] as const), ...plain.map((words) => [words, false] as const)]) {
      const result = await run(tools, "checkAvailability", { product: words, quantity: 2 });
      expect([words, result.needsDevice === true]).toEqual([words, expected]);
      const { needsDevice: _flag, deviceKind: _kind, ...rest } = result;
      expect(rest).toEqual(assessAvailability(inventory.resolve(words, 5), 2, context));
    }
    // The kind of device to ask about, whenever the question is needed or the product must fit a device.
    for (const [words, deviceKind] of [
      ["zszywki", "stapler"],
      ["folia do laminatora", "laminator"],
      ["toner hp", "printer"],
      ["toner czarny", "printer"],
      ["zszywki 24/6", "stapler"],
      ["folia do laminowania A4 80 mikronów", "laminator"],
      ["TON-LJ-BLK", "printer"],
      ["papier A4", undefined],
      ["zszywacz", undefined],
      ["toner CF259A", undefined],
    ] as const) {
      expect([words, (await run(tools, "checkAvailability", { product: words })).deviceKind]).toEqual([words, deviceKind]);
    }
    expect(await run(tools, "checkAvailability", { product: "toner do drukarki" })).toMatchObject({ status: "ambiguous", needsDevice: true });
  });

  test("refuses in Polish when neither a device nor a code is given", async () => {
    expect(await refusal(run(realTools(), "findCompatible", { kind: "toner" }))).toEqual({
      code: "invalid_request",
      message: "Proszę podać model urządzenia albo kod lub rozmiar z obecnego wkładu, zszywek czy folii, aby sprawdzić, co do niego pasuje.",
    });
  });

  test("its schema bounds the device, the code and the kind", async () => {
    const schema = asSchema(realTools().findCompatible.inputSchema);
    const valid = async (input: unknown) => (await schema.validate!(input)).success;
    expect(await valid({ device: "Brother HL-L2350DW", kind: "toner" })).toBe(true);
    expect(await valid({ cartridgeCode: "TN-2420" })).toBe(true);
    expect(await valid({})).toBe(true);
    expect(await valid({ device: "x".repeat(81) })).toBe(false);
    expect(await valid({ cartridgeCode: "x".repeat(31) })).toBe(false);
    expect(await valid({ device: "HL-L2350DW", kind: "paper" })).toBe(false);
  });
});

describe("topping up and restocking", () => {
  const ON = new Date("2026-12-17T10:00:00Z");
  const BALTIC = { customerId: "CUS-0001", proof: "piotr.sokolik@baltic-print.example.com" };
  const OWNER = { customerId: "CUS-0000", proof: "marek.wilk@wilk-consulting.example.com" };
  const PAPER = [{ sku: "PAP-A3-080", quantity: 2 }];

  function realTools() {
    const deps: AgentDeps = inMemory({
      inventory: createMemoryInventory(PRODUCTS, STOCK),
      customers: createMemoryCustomers(CUSTOMERS),
      orders: createMemoryOrders(ORDERS),
      patterns: createMemoryPurchasePatterns([...ORDERS, ...ORDER_ARCHIVE]),
      supply: createMemorySupply(SUPPLY, SUBSTITUTES),
      orderRequests: createMemoryOrderRequests(),
    });
    return { deps, tools: createTools(deps, undefined, ON) };
  }

  test("an empty basket with a matched proof answers what is due for restocking, and nothing else", async () => {
    const { tools } = realTools();
    const result = await run(tools, "suggestAddOns", { skus: [], ...BALTIC });
    expect(result).toMatchObject({ context: "product", basket: [], customerHistory: "used", customer: { id: "CUS-0001" } });
    // The tri-colour ink (67 days past its 48-day rhythm) and the bubble envelopes (113 past 84) are more than 60 days late.
    expect(result.suggestions.map((item) => [item.product.sku, item.reason, item.lastBoughtAt, item.usualIntervalDays])).toEqual([
      ["ENV-BOX-M", "reorder_due", "2026-09-09", 62],
    ]);
    expect((await run(tools, "suggestAddOns", { skus: [], customerId: "CUS-0019", proof: "jakub.zielny@ironbridge-machinery.example.com" })).suggestions.length).toBe(3);
    // The owner's account bought its regulars three days ago: nothing is due.
    expect((await run(tools, "suggestAddOns", { skus: [], ...OWNER })).suggestions).toEqual([]);
  });

  test("a device in the basket brings what fits it; without one, a consumable that must fit is never a general pairing", async () => {
    const { tools } = realTools();
    expect((await run(tools, "suggestAddOns", { skus: ["EQP-LAM-A4"] })).suggestions[0]).toMatchObject({
      product: { sku: "EQP-LMP-A4", fitsDevice: { kind: "laminator", code: "A4 80 mic" } },
      reason: "fits_device",
      anchorSku: "EQP-LAM-A4",
    });
    for (const sku of ["PAP-A4-080", "EQP-TRM-A4", "DSK-STP-25", "FIL-LA-A475"]) {
      const { suggestions } = await run(tools, "suggestAddOns", { skus: [sku] });
      expect([sku, suggestions.filter((item) => item.product.fitsDevice && item.reason === "bought_together")]).toEqual([sku, []]);
    }
  });

  test("no stapler, punch or laminator is offered to a verified customer who bought it within a year", async () => {
    const { tools } = realTools();
    const amber = { customerId: "CUS-0005", proof: CUSTOMERS.find((customer) => customer.id === "CUS-0005")?.contact.email ?? "" };
    const skus = async (input: AgentTools["suggestAddOns"]["input"]) =>
      (await run(tools, "suggestAddOns", input)).suggestions.map((item) => item.product.sku);
    // Amber Quay bought the 25-sheet stapler on ORD-10109.
    expect(await skus({ skus: ["DSK-CLP-33"] })).toContain("DSK-STP-25");
    expect(await skus({ skus: ["DSK-CLP-33"], ...amber })).not.toContain("DSK-STP-25");
    expect(await skus({ skus: ["DSK-CLP-33"], customerId: "CUS-0005", proof: "PL 1234567890" })).toContain("DSK-STP-25");
    // CUS-0001 and CUS-0003 bought it this year; CUS-0004 last on 2025-09-30, more than a year ago.
    for (const [customer, offered] of [["CUS-0001", false], ["CUS-0003", false], ["CUS-0004", true]] as const) {
      const proof = CUSTOMERS.find((each) => each.id === customer)?.contact.email ?? "";
      expect([customer, (await skus({ skus: ["DSK-CLP-33"], customerId: customer, proof })).includes("DSK-STP-25")]).toEqual([customer, offered]);
    }
  });

  test("a consumable in the basket means the customer has its device: no such device as a general pairing, only as their own habit", async () => {
    const { tools, deps } = realTools();
    const skus = async (input: AgentTools["suggestAddOns"]["input"], using = tools) =>
      (await run(using, "suggestAddOns", input)).suggestions.map((item) => `${item.product.sku}:${item.reason}`);
    // Without staples in the basket the stapler is a general pairing with paper clips.
    expect(await skus({ skus: ["DSK-CLP-33"] })).toContain("DSK-STP-25:bought_together");
    for (const basket of [["DSK-STA-246"], ["DSK-STA-246", "DSK-CLP-33"], ["EQP-LMP-A4"]]) {
      const offered = await skus({ skus: basket });
      expect([basket, offered.filter((entry) => /^(DSK-STP-25|EQP-LAM-A4):/.test(entry))]).toEqual([basket, []]);
    }
    // CUS-0023 buys staples with the stapler on six orders; once their last stapler is over a year old, that habit shows.
    const later = createTools(deps, undefined, new Date("2027-07-01T10:00:00Z"));
    const millpond = { customerId: "CUS-0023", proof: "monika.jawor@millpond-software-house.example.com" };
    expect(await skus({ skus: ["DSK-STA-246"], ...millpond }, later)).toContain("DSK-STP-25:customer_habit");
    expect(await skus({ skus: ["DSK-STA-246"], ...millpond })).not.toContain("DSK-STP-25:customer_habit");
  });

  test("a device's consumable that has to be brought in is still offered for it, with the day it can ship", async () => {
    const { tools } = realTools();
    const { suggestions } = await run(tools, "suggestAddOns", { skus: ["DSK-STP-25"] });
    expect(suggestions[0]).toMatchObject({
      product: { sku: "DSK-STA-246", available: 0 },
      reason: "fits_device",
      anchorSku: "DSK-STP-25",
      shipDate: "2026-12-29",
    });
    expect(suggestions.slice(1).every((item) => item.shipDate === undefined && item.product.available > 0)).toBe(true);
    // Out of stock and not a device's consumable: still left out.
    expect((await run(tools, "suggestAddOns", { skus: ["PAP-A4-080"], ...BALTIC })).suggestions.map((item) => item.product.sku)).not.toContain(
      "DSK-STA-246",
    );
  });

  test("staples come as a general pairing only for a customer who bought a stapler of ours that takes them", async () => {
    // Staples are short today; with some on the shelf, the paper buyers' pairing with them shows.
    const stock = STOCK.map((record) => (record.sku === "DSK-STA-246" ? { ...record, onHand: 100, reserved: 0 } : record));
    const deps: AgentDeps = { ...realTools().deps, inventory: inventoryInMemory(createMemoryInventory(PRODUCTS, stock)) };
    const tools = createTools(deps, undefined, ON);
    const skus = async (input: AgentTools["suggestAddOns"]["input"]) =>
      (await run(tools, "suggestAddOns", input)).suggestions.map((item) => `${item.product.sku}:${item.reason}`);

    expect(await skus({ skus: ["PAP-A4-080"] })).not.toContain("DSK-STA-246:bought_together");
    expect(await skus({ skus: ["PAP-A4-080"], customerId: "CUS-0007", proof: "katarzyna.borowik@greenfield-architects.example.com" })).not.toContain(
      "DSK-STA-246:bought_together",
    );
    // Baltic Print bought the 25-sheet stapler, which takes 24/6.
    expect(await skus({ skus: ["PAP-A4-080"], ...BALTIC })).toContain("DSK-STA-246:bought_together");
    expect(await skus({ skus: ["DSK-STP-25"] })).toContain("DSK-STA-246:fits_device");
  });

  test("a toner is never offered because other buyers take it: after Nordic's paper request, no Brother cartridge", async () => {
    const { tools } = realTools();
    const nordic = { customerId: "CUS-0003", proof: "tomasz.szafran@nordic-office-solutions.example.com" };
    const { request } = await run(tools, "requestOrder", { delivery: DELIVERY, ...nordic, lines: [{ sku: "PAP-A4-080", quantity: 10 }] });
    for (const input of [{ skus: ["PAP-A4-080"] }, { skus: ["PAP-A4-080"], ...nordic, afterRequestId: request.id }]) {
      const { suggestions } = await run(tools, "suggestAddOns", input);
      expect(suggestions.filter((item) => item.product.cartridgeCode && item.reason === "bought_together")).toEqual([]);
      expect(suggestions.map((item) => item.product.sku)).not.toContain("TON-LJ-BLK");
    }
  });

  test("an empty basket without a matched proof is refused, because only the customer's own history can answer it", async () => {
    const { tools } = realTools();
    const refused: ToolRefusal = {
      code: "invalid_request",
      message: "Aby sprawdzić, co warto domówić, potrzebujemy adresu e-mail zarejestrowanego na koncie w Northdesk.",
    };
    expect(await refusal(run(tools, "suggestAddOns", { skus: [] }))).toEqual(refused);
    expect(await refusal(run(tools, "suggestAddOns", { skus: [], customerId: "CUS-0001" }))).toEqual(refused);
    expect(await refusal(run(tools, "suggestAddOns", { skus: [], customerId: "CUS-0001", proof: "PL 1234567890" }))).toEqual(refused);
  });

  test("a top-up of the customer's own order not yet shipped carries relatedOrderId, and is a request of its own", async () => {
    const { tools, deps } = realTools();
    const plain = await run(tools, "requestOrder", { delivery: DELIVERY, ...OWNER, lines: PAPER });
    const topUp = await run(tools, "requestOrder", { delivery: DELIVERY, ...OWNER, lines: PAPER, relatedOrderId: " ord-10123 " });
    const packed = await run(tools, "requestOrder", { delivery: DELIVERY, ...OWNER, lines: PAPER, relatedOrderId: "ORD-10122" });

    expect(plain.request).not.toHaveProperty("relatedOrderId");
    expect(topUp.request).toMatchObject({ relatedOrderId: "ORD-10123", status: "open", lines: [{ sku: "PAP-A3-080", quantity: 2 }] });
    expect(packed.request.relatedOrderId).toBe("ORD-10122");
    expect(new Set([plain.request.id, topUp.request.id, packed.request.id]).size).toBe(3);
    expect((await run(tools, "requestOrder", { delivery: DELIVERY, ...OWNER, lines: PAPER, relatedOrderId: "ORD-10123" })).request.id).toBe(topUp.request.id);
    expect(await deps.orderRequests.list()).toHaveLength(3);
  });

  test("a top-up of a shipped, cancelled, unknown or another customer's order is refused", async () => {
    const { tools, deps } = realTools();
    const topUp = (relatedOrderId: string, who = OWNER) => refusal(run(tools, "requestOrder", { delivery: DELIVERY, ...who, lines: PAPER, relatedOrderId }));
    const shipped = "To zamówienie zostało już wysłane, więc nie da się dołączyć do niego nowych pozycji. Możemy wysłać osobną prośbę.";
    const missing: ToolRefusal = { code: "not_found", message: "Nie znaleźliśmy zamówienia o tym numerze na tym koncie." };

    expect(await topUp("ORD-10121")).toEqual({ code: "invalid_request", message: shipped });
    expect(await topUp("ORD-10011", { customerId: "CUS-0015", proof: "magdalena.dereniak@quillstone-publishing-house.example.com" })).toEqual({
      code: "invalid_request",
      message: "To zamówienie zostało anulowane, więc nie można do niego nic dołączyć. Możemy wysłać nową prośbę.",
    });
    expect(await topUp("ORD-10112")).toEqual(missing);
    expect(await topUp("ORD-99999")).toEqual(missing);
    expect(await topUp("ORD-10123", { ...OWNER, proof: "PL 1234567890" })).toEqual(CONTACT_EMAIL_REQUIRED);
    expect(await deps.orderRequests.list()).toEqual([]);
  });

  test("past orders come with the customer's own open requests only", async () => {
    const { tools, deps } = realTools();
    const mine = await run(tools, "requestOrder", { delivery: DELIVERY, ...OWNER, lines: PAPER, relatedOrderId: "ORD-10123" });
    const withdrawn = await run(tools, "requestOrder", { delivery: DELIVERY, ...OWNER, lines: [{ sku: "WRI-BP-BLU", quantity: 1 }] });
    await run(tools, "cancelOrderRequest", { requestId: withdrawn.request.id, proof: OWNER.proof });
    await run(tools, "requestOrder", { delivery: DELIVERY, ...BALTIC, lines: PAPER });
    const decided = await run(tools, "requestOrder", { delivery: DELIVERY, ...OWNER, lines: [{ sku: "PAP-A3-080", quantity: 3 }] });
    await deps.orderRequests.decide(decided.request.id, "accepted", ON);

    const { openRequests, orders } = await run(tools, "getRecentOrders", OWNER);
    expect(openRequests).toEqual([mine.request]);
    expect(orders.map((order) => [order.id, order.status]).slice(0, 3)).toEqual([
      ["ORD-10123", "processing"],
      ["ORD-10122", "packed"],
      ["ORD-10121", "shipped"],
    ]);
  });
});

describe("checkAvailability", () => {
  test("reports stock, the missing quantity and how the rest arrives", async () => {
    const { tools } = setup();
    expect(await run(tools, "checkAvailability", { product: "papier A4", quantity: 7 })).toMatchObject({
      status: "out_of_stock",
      availableNow: 0,
      missing: 7,
      total: 132.3,
      totalGross: 162.73,
      vatRate: 0.23,
      // Three working days to arrive (Friday 18), shipped on Monday 21, delivered on Tuesday 22.
      orderOption: { quantity: 10, source: "supplier_order", expectedDate: "2026-12-21" },
      shipDate: "2026-12-21",
      deliveryDate: "2026-12-22",
      alternatives: [],
    });
    expect(await run(tools, "checkAvailability", { product: "toner czarny", quantity: 3 })).toMatchObject({
      status: "out_of_stock",
      orderOption: { quantity: 3, source: "planned_restock", expectedDate: "2026-12-23" },
    });
    expect(await run(tools, "checkAvailability", { product: "długopisy", quantity: 30 })).toMatchObject({
      status: "partial",
      availableNow: 25,
      missing: 5,
    });
  });

  test("asks back when the words fit several products", async () => {
    const { tools } = setup();
    const result = await run(tools, "checkAvailability", { product: "ryza papieru", quantity: 30 });
    expect(result.status).toBe("ambiguous");
    expect(result.candidates?.map((item) => item.sku)).toEqual(["PAP-A4-080", "PAP-A3-080"]);
  });

  test("bounds the quantity", async () => {
    const { tools } = setup();
    const schema = asSchema(tools.checkAvailability.inputSchema);
    const valid = async (input: unknown) => (await schema.validate!(input)).success;
    expect(await valid({ product: "papier", quantity: 1 })).toBe(true);
    expect(await valid({ product: "papier" })).toBe(true);
    expect(await valid({ product: "papier", quantity: 0 })).toBe(false);
    expect(await valid({ product: "papier", quantity: 2.5 })).toBe(false);
    expect(await valid({ product: "", quantity: 1 })).toBe(false);
  });
});

describe("identifyCustomer", () => {
  test("returns only id, company and city", async () => {
    const { tools } = setup();
    expect(await run(tools, "identifyCustomer", { company: "Baltic Print", taxId: TAX_ID_0001 })).toEqual({
      status: "identified",
      customer: { id: "CUS-0001", company: "Baltic Print Sp. z o.o.", city: "Gdańsk" },
    });
    expect(await run(tools, "identifyCustomer", { contactName: "Anna Zielny" })).toEqual({
      status: "ambiguous",
      candidates: [
        { id: "CUS-0001", company: "Baltic Print Sp. z o.o.", city: "Gdańsk" },
        { id: "CUS-0002", company: "Baltic Print Services", city: "Gdynia" },
        { id: "CUS-0003", company: "Copperline Law Partners", city: "Warszawa" },
      ],
    });
  });

  test("needs at least one identifier", async () => {
    const { tools } = setup();
    const schema = asSchema(tools.identifyCustomer.inputSchema);
    expect((await schema.validate!({})).success).toBe(false);
    expect((await schema.validate!({ email: "a@b.example.com" })).success).toBe(true);
  });
});

describe("getRecentOrders", () => {
  test("returns the orders when the proof is the tax id or the registered e-mail", async () => {
    const { tools } = setup();
    const byTaxId = await run(tools, "getRecentOrders", { customerId: "cus-0001", proof: "OFFICE@cus-0001.example.com" });
    const byEmail = await run(tools, "getRecentOrders", { customerId: "CUS-0002", proof: PROOF_0002.toUpperCase() });
    expect(byTaxId.customer).toEqual({ id: "CUS-0001", company: "Baltic Print Sp. z o.o.", city: "Gdańsk" });
    expect(byTaxId.orders.map((order) => order.id)).toEqual(["ORD-0012", "ORD-0011", "ORD-0010", "ORD-0009", "ORD-0008"]);
    expect(byEmail.orders.map((order) => order.id)).toEqual(["ORD-0013"]);
    expect(byEmail.orders[0]?.lines[0]).toEqual({
      sku: "PAP-A4-080",
      name: "Copy paper A4 80 g, white",
      namePl: "Papier ksero A4 80 g, biały",
      quantity: 2,
      unitPrice: 18.9,
    });
    expect((await run(tools, "getRecentOrders", { customerId: "CUS-0001", proof: PROOF_0001, limit: 10 })).orders).toHaveLength(10);
  });

  test("refuses a wrong proof and an unknown account with the same message", async () => {
    const { tools, traces } = setup();
    for (const input of [
      { customerId: "CUS-0001", proof: "Baltic Print" },
      { customerId: "CUS-0001", proof: "Anna Zielny" },
      { customerId: "CUS-0001", proof: PROOF_0002 },
      { customerId: "CUS-0001", proof: TAX_ID_0001 },
      { customerId: "CUS-0001", proof: "0000010000" },
      { customerId: "CUS-9999", proof: PROOF_0001 },
    ]) {
      expect(await refusal(run(tools, "getRecentOrders", input))).toEqual(PROOF_REQUIRED);
    }
    expect(traces.every((trace) => !trace.ok)).toBe(true);
    expect(traces).toHaveLength(6);
  });

  test("requires a proof and bounds the limit", async () => {
    const { tools } = setup();
    const schema = asSchema(tools.getRecentOrders.inputSchema);
    const valid = async (input: unknown) => (await schema.validate!(input)).success;
    expect(await valid({ customerId: "CUS-0001" })).toBe(false);
    expect(await valid({ customerId: "CUS-0001", proof: PROOF_0001, limit: 10 })).toBe(true);
    expect(await valid({ customerId: "CUS-0001", proof: PROOF_0001, limit: 11 })).toBe(false);
    expect(await valid({ customerId: "CUS-0001", proof: PROOF_0001, limit: 0 })).toBe(false);
  });
});

describe("suggestAddOns", () => {
  const PENS = {
    sku: "WRI-BP-BLU",
    name: "Ballpoint pen, blue",
    namePl: "Długopis, niebieski",
    category: "Writing",
    unit: "box of 50",
    unitPl: "pudełko (50 szt.)",
    piecesPerUnit: 50,
    unitPrice: 39,
    unitPriceGross: 47.97,
    available: 25,
  };

  test("gives anyone the general pairings, as catalogue items with their reason", async () => {
    const { tools } = setup();
    expect(await run(tools, "suggestAddOns", { skus: ["pap-a4-080"] })).toEqual({
      context: "product",
      basket: [{ sku: "PAP-A4-080", name: "Copy paper A4 80 g, white", namePl: "Papier ksero A4 80 g, biały" }],
      customerHistory: "no_proof",
      suggestions: [
        { product: PENS, reason: "bought_together", anchorSku: "PAP-A4-080", ordersWithAnchor: 22, boughtTogether: 6, share: 0.27 },
      ],
    });
  });

  test("with a matching proof, the customer's own habit comes first, with their count", async () => {
    const { tools } = setup();
    expect(await run(tools, "suggestAddOns", { skus: ["PAP-A3-080"], customerId: "cus-0003", proof: PROOF_0003 })).toEqual({
      context: "product",
      basket: [{ sku: "PAP-A3-080", name: "Copy paper A3 80 g, white", namePl: "Papier ksero A3 80 g, biały" }],
      customer: { id: "CUS-0003", company: "Copperline Law Partners", city: "Warszawa" },
      customerHistory: "used",
      suggestions: [
        {
          product: PENS,
          reason: "customer_habit",
          anchorSku: "PAP-A3-080",
          ordersWithAnchor: 2,
          boughtTogether: 2,
          share: 1,
          customerBoughtTogether: 2,
        },
      ],
    });
    const proven = await run(tools, "suggestAddOns", { skus: ["PAP-A4-080"], customerId: "CUS-0001", proof: PROOF_0001 });
    expect(proven.suggestions.map((item) => [item.product.sku, item.reason, item.customerBoughtTogether])).toEqual([
      ["WRI-BP-BLU", "customer_habit", 4],
    ]);
  });

  test("without a matching proof the answer is the one anyone gets, with no customer fields", async () => {
    const { tools } = setup();
    const general = await run(tools, "suggestAddOns", { skus: ["PAP-A4-080"] });
    expect(await run(tools, "suggestAddOns", { skus: ["PAP-A3-080"] })).toMatchObject({ suggestions: [] });
    for (const [input, customerHistory] of [
      [{ skus: ["PAP-A4-080"], customerId: "CUS-0001" }, "no_proof"],
      [{ skus: ["PAP-A4-080"], customerId: "CUS-0001", proof: PROOF_0002 }, "proof_rejected"],
      [{ skus: ["PAP-A4-080"], customerId: "CUS-0001", proof: TAX_ID_0001 }, "proof_rejected"],
      [{ skus: ["PAP-A4-080"], customerId: "CUS-9999", proof: PROOF_0001 }, "proof_rejected"],
    ] satisfies [AgentTools["suggestAddOns"]["input"], AgentTools["suggestAddOns"]["output"]["customerHistory"]][]) {
      expect(await run(tools, "suggestAddOns", input)).toEqual({ ...general, customerHistory });
    }
  });

  test("leaves out the basket, excluded products and add-ons that cannot be sold today, even a customer's own habit", async () => {
    const { tools, deps } = setup();
    // Toner is on 5 of the paper orders and the habit of CUS-0002, but none is in stock.
    expect(deps.patterns.addOns(["PAP-A4-080"], { customerId: "CUS-0002", today: "2026-12-15", reorderable: () => true }).map((item) => item.sku)).toEqual([
      "TON-LJ-BLK",
      "WRI-BP-BLU",
    ]);
    const proven = await run(tools, "suggestAddOns", { skus: ["PAP-A4-080"], customerId: "CUS-0002", proof: PROOF_0002 });
    expect(proven.suggestions.map((item) => [item.product.sku, item.reason, item.customerBoughtTogether])).toEqual([
      ["WRI-BP-BLU", "bought_together", 0],
    ]);
    expect((await run(tools, "suggestAddOns", { skus: ["PAP-A4-080", "WRI-BP-BLU"] })).suggestions).toEqual([]);
    expect((await run(tools, "suggestAddOns", { skus: ["PAP-A4-080"], exclude: ["wri-bp-blu", "NOPE-1"] })).suggestions).toEqual([]);
  });

  test("names each basket product once and refuses an unknown one", async () => {
    const { tools } = setup();
    const result = await run(tools, "suggestAddOns", { skus: ["PAP-A4-080", "pap-a4-080", "PAP-A3-080"] });
    expect(result.basket.map((item) => item.sku)).toEqual(["PAP-A4-080", "PAP-A3-080"]);
    expect(await refusal(run(tools, "suggestAddOns", { skus: ["PAP-A4-080", "NOPE-1"] }))).toEqual({
      code: "unknown_product",
      message: "Nie znaleźliśmy tego produktu w katalogu Northdesk.",
    });
  });

  test("after the customer's own request, its lines are the basket and the context is after_order", async () => {
    const { tools } = setup();
    const { request } = await run(tools, "requestOrder", {
      delivery: DELIVERY,
      customerId: "CUS-0003",
      proof: PROOF_0003,
      lines: [
        { sku: "PAP-A3-080", quantity: 2 },
        { sku: "PAP-A4-080", quantity: 2 },
      ],
    });
    const proven = { customerId: "CUS-0003", proof: PROOF_0003 };

    const after = await run(tools, "suggestAddOns", { skus: ["PAP-A3-080"], ...proven, afterRequestId: request.id.toLowerCase() });
    expect(after.context).toBe("after_order");
    expect(after.basket.map((item) => item.sku)).toEqual(["PAP-A3-080", "PAP-A4-080"]);
    expect(after.suggestions.map((item) => [item.product.sku, item.reason, item.anchorSku])).toEqual([
      ["WRI-BP-BLU", "customer_habit", "PAP-A4-080"],
    ]);

    const general = await run(tools, "suggestAddOns", { skus: ["PAP-A3-080"], ...proven });
    for (const input of [
      { skus: ["PAP-A3-080"], ...proven, afterRequestId: "OR-404" },
      { skus: ["PAP-A3-080"], customerId: "CUS-0001", proof: PROOF_0001, afterRequestId: request.id },
      { skus: ["PAP-A3-080"], customerId: "CUS-0003", afterRequestId: request.id },
    ]) {
      const result = await run(tools, "suggestAddOns", input);
      expect(result.context).toBe("product");
      expect(result.basket.map((item) => item.sku)).toEqual(["PAP-A3-080"]);
    }
    expect(general.context).toBe("product");
  });

  test("its schema takes a basket of up to 20 products and up to 40 exclusions", async () => {
    const { tools } = setup();
    const schema = asSchema(tools.suggestAddOns.inputSchema);
    const valid = async (input: unknown) => (await schema.validate!(input)).success;
    expect(await valid({ skus: ["PAP-A4-080"] })).toBe(true);
    expect(await valid({ sku: "PAP-A4-080" })).toBe(false);
    expect(await valid({ skus: [] })).toBe(true);
    expect(await valid({ skus: Array.from({ length: 20 }, () => "PAP-A4-080") })).toBe(true);
    expect(await valid({ skus: Array.from({ length: 21 }, () => "PAP-A4-080") })).toBe(false);
    expect(await valid({ skus: ["PAP-A4-080"], exclude: Array.from({ length: 40 }, () => "X") })).toBe(true);
    expect(await valid({ skus: ["PAP-A4-080"], exclude: Array.from({ length: 41 }, () => "X") })).toBe(false);
  });
});

describe("requestOrder", () => {
  test("creates one open request, split into stock and supply, and changes no stock", async () => {
    const { tools, deps } = setup();
    const before = (await deps.inventory.stock()).list();

    const { request } = await run(tools, "requestOrder", {
      delivery: DELIVERY,
      customerId: "cus-0003",
      proof: PROOF_0003,
      lines: [
        { sku: "PAP-A3-080", quantity: 10 },
        { sku: "PAP-A4-080", quantity: 12 },
      ],
    });

    expect(request).toEqual({
      id: "OR-AAAAAA",
      customer: { id: "CUS-0003", company: "Copperline Law Partners", city: "Warszawa" },
      contact: { email: "office@cus-0003.example.com" },
      verification: "registered_email",
      delivery: DELIVERY,
      lines: [
        {
          sku: "PAP-A3-080",
          name: "Copy paper A3 80 g, white",
          namePl: "Papier ksero A3 80 g, biały",
          unitPl: "ryza (500 ark.)",
          quantity: 10,
          unitPrice: 38.9,
          fromStock: 10,
          toOrder: 0,
        },
        {
          sku: "PAP-A4-080",
          name: "Copy paper A4 80 g, white",
          namePl: "Papier ksero A4 80 g, biały",
          unitPl: "ryza (500 ark.)",
          quantity: 12,
          unitPrice: 18.9,
          fromStock: 0,
          toOrder: 12,
          toOrderSource: "supplier_order",
        },
      ],
      total: 615.8,
      totalGross: 757.43,
      expectedDate: "2026-12-21",
      deliveryDate: "2026-12-22",
      status: "open",
      createdAt: "2026-12-15T09:30:00.000Z",
    });
    expect(await deps.orderRequests.list()).toHaveLength(1);
    expect((await deps.inventory.stock()).list()).toEqual(before);
    expect(await deps.inventory.listRequests()).toEqual([]);
  });

  test("an identical open request is returned instead of a second one", async () => {
    const { tools, deps } = setup();
    const lines = [
      { sku: "PAP-A3-080", quantity: 10 },
      { sku: "WRI-BP-BLU", quantity: 2 },
    ];
    const first = await run(tools, "requestOrder", { delivery: DELIVERY, customerId: "CUS-0003", proof: PROOF_0003, lines });
    const again = await run(tools, "requestOrder", { delivery: DELIVERY, customerId: "CUS-0003", proof: "office@cus-0003.example.com", lines: [...lines].reverse() });
    const changed = await run(tools, "requestOrder", {
      delivery: DELIVERY,
      customerId: "CUS-0003",
      proof: PROOF_0003,
      lines: [{ sku: "PAP-A3-080", quantity: 11 }],
    });

    expect(again.request).toEqual(first.request);
    expect(changed.request.id).toBe("OR-AAAAAB");
    expect(await deps.orderRequests.list()).toHaveLength(2);
  });

  test("refuses a proof that is not an e-mail address, and an e-mail that is neither registered nor confirmed", async () => {
    const { tools, deps, traces } = setup();
    const lines = [{ sku: "PAP-A3-080", quantity: 1 }];
    for (const proof of ["Copperline Law Partners", "Anna Zielny", TAX_ID_0001, "office@", "office@cus-0003"]) {
      expect(await refusal(run(tools, "requestOrder", { delivery: DELIVERY, customerId: "CUS-0003", proof, lines }))).toEqual(CONTACT_EMAIL_REQUIRED);
    }
    for (const input of [
      { delivery: DELIVERY, customerId: "CUS-0003", proof: PROOF_0001, lines },
      { delivery: DELIVERY, customerId: "CUS-0003", proof: "jan.nowak@example.com", customerConfirmed: false, lines },
      { delivery: DELIVERY, customerId: "CUS-9999", proof: PROOF_0003, lines },
      { delivery: DELIVERY, customerId: "CUS-9999", proof: "jan.nowak@example.com", customerConfirmed: true, lines },
    ]) {
      expect(await refusal(run(tools, "requestOrder", input))).toEqual(CONFIRMATION_REQUIRED);
    }
    expect(traces.every((trace) => !trace.ok)).toBe(true);
    expect(traces).toHaveLength(9);
    expect(await deps.orderRequests.list()).toEqual([]);
  });

  test("refuses unknown SKUs and quantities that cannot be supplied", async () => {
    const { tools, deps } = setup();
    const order = (lines: { sku: string; quantity: number }[]) => ({ delivery: DELIVERY, customerId: "CUS-0001", proof: PROOF_0001, lines });
    expect((await refusal(run(tools, "requestOrder", order([{ sku: "NOPE-1", quantity: 1 }]))))?.code).toBe("unknown_product");
    expect(await refusal(run(tools, "requestOrder", order([{ sku: "WRI-BP-BLU", quantity: 26 }])))).toEqual({
      code: "cannot_supply",
      message: "Długopis, niebieski: możemy dostarczyć najwyżej 25 (pudełko (50 szt.)); reszty nie da się zamówić u dostawcy.",
    });
    expect(await deps.orderRequests.list()).toEqual([]);
  });
});

describe("requestOrder from someone without the registered e-mail", () => {
  const LINES = [{ sku: "PAP-A3-080", quantity: 2 }];
  const GUEST = "jan.nowak@example.com";
  const NEW_CUSTOMER = { company: "Lipowa Studio", taxId: "PL 526-104-08-28", city: "Kraków", contactName: "Jan Nowak", phone: "+48 600 100 200" };

  test("a customer who confirmed the account sends with their own e-mail, which unlocks no history", async () => {
    const { tools, deps } = setup();
    const input = { delivery: DELIVERY, customerId: "CUS-0003", customerConfirmed: true, proof: " Jan.Nowak@Example.com ", lines: LINES };
    const sent = await run(tools, "requestOrder", input);

    expect(sent.createdCustomer).toBeUndefined();
    expect(sent.request).toMatchObject({
      customer: { id: "CUS-0003", company: "Copperline Law Partners", city: "Warszawa" },
      contact: { email: GUEST },
      verification: "customer_confirmed",
    });
    expect(sent.request.contact).toEqual({ email: GUEST });
    expect(sent.request.receipt).toBeUndefined();
    expect((await run(tools, "requestOrder", input)).request.id).toBe(sent.request.id);
    expect(await refusal(run(tools, "getRecentOrders", { customerId: "CUS-0003", proof: GUEST }))).toEqual(PROOF_REQUIRED);
    const addOns = await run(tools, "suggestAddOns", { skus: ["PAP-A3-080"], customerId: "CUS-0003", proof: GUEST, afterRequestId: sent.request.id });
    expect(addOns).toMatchObject({ context: "product", customerHistory: "proof_rejected" });
    expect(addOns.customer).toBeUndefined();
    expect(await deps.customers.list()).toHaveLength(3);
    expect(await deps.orderRequests.list()).toHaveLength(1);
  });

  test("a top-up of an earlier order needs the registered e-mail, a confirmation is not enough", async () => {
    const { tools, deps } = setup();
    const input = { delivery: DELIVERY, customerId: "CUS-0001", customerConfirmed: true, proof: GUEST, lines: LINES, relatedOrderId: "ORD-0012" };
    expect(await refusal(run(tools, "requestOrder", input))).toEqual(PROOF_REQUIRED);
    expect(await deps.orderRequests.list()).toEqual([]);
  });

  test("gives exactly one of an account and a new customer", async () => {
    const { tools } = setup();
    const oneAccount: ToolRefusal = {
      code: "invalid_request",
      message: "Nie udało się ustalić, dla której firmy jest ta prośba. Proszę podać nazwę firmy i NIP.",
    };
    expect(await refusal(run(tools, "requestOrder", { delivery: DELIVERY, proof: GUEST, lines: LINES }))).toEqual(oneAccount);
    expect(await refusal(run(tools, "requestOrder", { delivery: DELIVERY, customerId: "CUS-0001", newCustomer: NEW_CUSTOMER, proof: GUEST, lines: LINES }))).toEqual(
      oneAccount,
    );
  });

  test("a new customer gets the next account, found at once, and the request says so", async () => {
    const { tools, deps } = setup();
    const sent = await run(tools, "requestOrder", { delivery: DELIVERY, newCustomer: NEW_CUSTOMER, proof: GUEST, lines: LINES });

    const ref = { id: "CUS-0004", company: "Lipowa Studio", city: "Kraków" };
    expect(sent.createdCustomer).toEqual(ref);
    expect(sent.request).toMatchObject({
      id: "OR-AAAAAA",
      customer: ref,
      contact: { name: "Jan Nowak", email: GUEST, phone: "+48 600 100 200" },
      verification: "new_customer",
      status: "open",
    });
    expect(await deps.customers.get("cus-0004")).toEqual({
      ...ref,
      taxId: "5261040828",
      contact: { name: "Jan Nowak", email: GUEST, phone: "+48 600 100 200" },
      customerSince: "2026-12-15",
      createdFromChat: "2026-12-15T09:30:00.000Z",
    });
    expect(await run(tools, "identifyCustomer", { company: "Lipowa Studio", taxId: "526-104-08-28" })).toEqual({ status: "identified", customer: ref });
    expect(await run(tools, "identifyCustomer", { email: GUEST })).toEqual({ status: "verified", customer: ref });
    expect(await run(tools, "getRecentOrders", { customerId: "CUS-0004", proof: GUEST })).toEqual({
      customer: ref,
      orders: [],
      openRequests: [sent.request],
    });

    expect(sent.request.receipt).toBeUndefined();
    const retried = await run(tools, "requestOrder", { delivery: DELIVERY, newCustomer: NEW_CUSTOMER, proof: GUEST, lines: LINES });
    expect(retried).toEqual({ request: sent.request, alreadyOpen: true });
    expect(await deps.customers.list()).toHaveLength(4);
  });

  test("without a phone the account has an empty one and the request none", async () => {
    const { tools, deps } = setup();
    const { phone: _, ...withoutPhone } = NEW_CUSTOMER;
    const { request } = await run(tools, "requestOrder", { delivery: DELIVERY, newCustomer: withoutPhone, proof: GUEST, lines: LINES });
    expect(request.contact).toEqual({ name: "Jan Nowak", email: GUEST });
    expect((await deps.customers.get("CUS-0004"))?.contact.phone).toBe("");
  });

  test("the tax id of an account sends to it only with its registered e-mail; otherwise nothing is created", async () => {
    const { tools, deps } = setup();
    const known = { ...NEW_CUSTOMER, taxId: TAX_ID_0001 };

    const sent = await run(tools, "requestOrder", { delivery: DELIVERY, newCustomer: known, proof: PROOF_0001, lines: LINES });
    expect(sent.createdCustomer).toBeUndefined();
    expect(sent.request).toMatchObject({
      customer: { id: "CUS-0001" },
      contact: { email: PROOF_0001 },
      verification: "registered_email",
    });

    expect(await refusal(run(tools, "requestOrder", { delivery: DELIVERY, newCustomer: known, proof: GUEST, lines: LINES }))).toEqual(ACCOUNT_EXISTS);
    expect(await refusal(run(tools, "requestOrder", { delivery: DELIVERY, newCustomer: known, proof: PROOF_0002, lines: LINES }))).toEqual(ACCOUNT_EXISTS);
    // A new tax id with the e-mail registered on another account.
    expect(await refusal(run(tools, "requestOrder", { delivery: DELIVERY, newCustomer: NEW_CUSTOMER, proof: PROOF_0002, lines: LINES }))).toEqual(EMAIL_OF_ANOTHER);
    expect(await deps.customers.list()).toHaveLength(3);
    expect(await deps.orderRequests.list()).toHaveLength(1);
  });

  test("a new customer without a NIP gets an account without one, and every request under it is for a receipt", async () => {
    const { tools, deps } = setup();
    const { taxId: _, ...withoutTaxId } = NEW_CUSTOMER;
    const sent = await run(tools, "requestOrder", { delivery: DELIVERY, newCustomer: withoutTaxId, proof: GUEST, lines: LINES });

    expect(sent.createdCustomer?.id).toBe("CUS-0004");
    expect(sent.request).toMatchObject({ verification: "new_customer", receipt: true });
    expect((await deps.customers.get("CUS-0004"))?.taxId).toBe("");
    expect(await run(tools, "requestOrder", { delivery: DELIVERY, newCustomer: withoutTaxId, proof: GUEST, lines: LINES })).toEqual({ request: sent.request, alreadyOpen: true });

    const later = await run(tools, "requestOrder", { delivery: DELIVERY, customerId: "CUS-0004", proof: GUEST, lines: [{ sku: "WRI-BP-BLU", quantity: 1 }] });
    expect(later.request).toMatchObject({ verification: "registered_email", receipt: true });
    const amended = await run(tools, "amendOrderRequest", { requestId: later.request.id, proof: GUEST, lines: [{ sku: "TON-LJ-BLK", quantity: 1 }] });
    expect(amended.request.receipt).toBe(true);

    const registered = await run(tools, "requestOrder", { delivery: DELIVERY, customerId: "CUS-0001", proof: PROOF_0001, lines: LINES });
    expect(registered.request.receipt).toBeUndefined();
    expect((await deps.orderRequests.list()).filter((request) => request.receipt).map((request) => request.customer.id)).toEqual(["CUS-0004", "CUS-0004"]);
  });

  test("a second company with the same e-mail and no NIP is not sent to the first one's account", async () => {
    const { tools, deps } = setup();
    const { taxId: _, ...first } = NEW_CUSTOMER;
    const send = (company: string, lines = LINES) => run(tools, "requestOrder", { delivery: DELIVERY, newCustomer: { ...first, company }, proof: GUEST, lines });
    await send(first.company);
    expect(await refusal(send("Brzozowa Pracownia"))).toEqual(EMAIL_OF_ANOTHER);
    expect((await send(first.company.toUpperCase(), [{ sku: "WRI-BP-BLU", quantity: 1 }])).request.customer.company).toBe(first.company);
    expect(await deps.customers.list()).toHaveLength(4);
    expect(await deps.orderRequests.list()).toHaveLength(2);

    await run(tools, "requestOrder", { delivery: DELIVERY, newCustomer: { ...first, company: "Biuro Rachunkowe" }, proof: "biuro@example.com", lines: LINES });
    expect((await run(tools, "requestOrder", { delivery: DELIVERY, newCustomer: { ...first, company: "Biuro Rachunkowe" }, proof: "biuro@example.com", lines: LINES })).alreadyOpen).toBe(true);
  });

  test("an empty tax id matches no account", async () => {
    const { tools, deps } = setup();
    const { taxId: _, ...withoutTaxId } = NEW_CUSTOMER;
    await run(tools, "requestOrder", { delivery: DELIVERY, newCustomer: withoutTaxId, proof: GUEST, lines: LINES });

    const other = await run(tools, "requestOrder", { delivery: DELIVERY, newCustomer: { ...withoutTaxId, company: "Brzozowa Pracownia" }, proof: "ola@example.com", lines: LINES });
    expect(other.createdCustomer?.id).toBe("CUS-0005");
    // The same e-mail without a NIP under another company is still the account it is registered on.
    expect(await refusal(run(tools, "requestOrder", { delivery: DELIVERY, newCustomer: { ...NEW_CUSTOMER, taxId: "1234563218" }, proof: GUEST, lines: LINES }))).toEqual(
      EMAIL_OF_ANOTHER,
    );
    for (const taxId of ["PL", " - ", "0000000000"]) {
      expect(await run(tools, "identifyCustomer", { taxId })).toEqual({ status: "not_found" });
    }
    expect(await run(tools, "identifyCustomer", { company: "Lipowa Studio", taxId: "PL" })).toEqual({ status: "not_found" });
    for (const query of ["", "PL", "0000000000", "5261040828"]) {
      expect((await deps.customers.search(query, 10)).map((customer) => customer.id).filter((id) => id === "CUS-0004" || id === "CUS-0005")).toEqual([]);
    }
  });

  test("refuses a tax id that is not 10 digits", async () => {
    const { tools, deps } = setup();
    for (const taxId of ["123", "PL 52610408281", "ABCDEFGHIJ"]) {
      expect(await refusal(run(tools, "requestOrder", { delivery: DELIVERY, newCustomer: { ...NEW_CUSTOMER, taxId }, proof: GUEST, lines: LINES }))).toEqual({
        code: "invalid_request",
        message: "Proszę sprawdzić NIP firmy: powinien mieć 10 cyfr. Bez NIP-u wystawimy paragon zamiast faktury VAT.",
      });
    }
    expect(await refusal(run(tools, "requestOrder", { delivery: DELIVERY, newCustomer: NEW_CUSTOMER, proof: "Jan Nowak", lines: LINES }))).toEqual(
      CONTACT_EMAIL_REQUIRED,
    );
    expect(await deps.customers.list()).toHaveLength(3);
  });

  test("a request that is refused leaves no account behind", async () => {
    const { tools, deps } = setup();
    const send = (input: Partial<AgentTools["requestOrder"]["input"]>) =>
      refusal(run(tools, "requestOrder", { delivery: DELIVERY, newCustomer: NEW_CUSTOMER, proof: GUEST, lines: LINES, ...input }));
    expect(await send({ lines: [{ sku: "NOPE-1", quantity: 1 }] })).toMatchObject({ code: "unknown_product" });
    expect(await send({ lines: [{ sku: "WRI-BP-BLU", quantity: 26 }] })).toMatchObject({ code: "cannot_supply" });
    expect(await send({ relatedOrderId: "ORD-0012" })).toEqual(PROOF_REQUIRED);
    expect(await deps.customers.list()).toHaveLength(3);
    expect(await deps.orderRequests.list()).toEqual([]);
  });

  test("the e-mail a request was sent with may add to it and withdraw it, as may the account's registered one", async () => {
    const { tools, deps } = setup();
    const { request } = await run(tools, "requestOrder", { delivery: DELIVERY, customerId: "CUS-0003", customerConfirmed: true, proof: GUEST, lines: LINES });

    const byGuest = await run(tools, "amendOrderRequest", { requestId: request.id, proof: "JAN.NOWAK@example.com", lines: [{ sku: "WRI-BP-BLU", quantity: 1 }] });
    expect(byGuest.request.lines).toHaveLength(2);
    const byOwner = await run(tools, "amendOrderRequest", { requestId: request.id, proof: PROOF_0003, lines: [{ sku: "TON-LJ-BLK", quantity: 1 }] });
    expect(byOwner.request.lines).toHaveLength(3);
    for (const proof of [PROOF_0001, "anna@example.com", "Jan Nowak"]) {
      expect(await refusal(run(tools, "amendOrderRequest", { requestId: request.id, proof, lines: [{ sku: "PAP-A4-080", quantity: 1 }] }))).toEqual(
        REQUEST_PROOF_REQUIRED,
      );
      expect(await refusal(run(tools, "cancelOrderRequest", { requestId: request.id, proof }))).toEqual(REQUEST_PROOF_REQUIRED);
    }
    expect((await run(tools, "cancelOrderRequest", { requestId: request.id, proof: GUEST })).request.status).toBe("cancelled");
    expect((await deps.orderRequests.list())[0]?.lines).toHaveLength(3);
  });
});

describe("delivery to the account's address", () => {
  const LINES = [{ sku: "PAP-A3-080", quantity: 2 }];
  const GUEST = "jan.nowak@example.com";
  const FULL = { recipient: "Baltic Print Sp. z o.o.", street: "ul. Grunwaldzka 82", postalCode: "80-244", city: "Gdańsk" };

  test("with the registered e-mail the whole address is stored and shown, marked as the account's", async () => {
    const { tools, deps } = setup();
    const { request } = await run(tools, "requestOrder", { customerId: "CUS-0001", proof: PROOF_0001, lines: LINES, delivery: { accountAddress: true } });
    expect(request).toMatchObject({ delivery: FULL, deliveryFromAccount: true, verification: "registered_email" });
    expect((await deps.orderRequests.list())[0]).toMatchObject({ delivery: FULL, deliveryFromAccount: true });
    expect((await run(tools, "getRecentOrders", { customerId: "CUS-0001", proof: PROOF_0001 })).openRequests[0]?.delivery).toEqual(FULL);
  });

  test("for a customer who only confirmed the account, the chat sees the city and nothing else of the address", async () => {
    const { tools, deps } = setup();
    const input = {
      customerId: "CUS-0001",
      customerConfirmed: true,
      proof: GUEST,
      lines: LINES,
      delivery: { accountAddress: true as const, recipient: "Jan Nowak", phone: "600 100 200" },
    };
    const { request } = await run(tools, "requestOrder", input);
    const shown = { recipient: "Jan Nowak", street: "", postalCode: "", city: "Gdańsk", phone: "600 100 200" };
    expect(request).toMatchObject({ delivery: shown, deliveryFromAccount: true, verification: "customer_confirmed" });
    expect((await deps.orderRequests.list())[0]?.delivery).toEqual({ ...FULL, recipient: "Jan Nowak", phone: "600 100 200" });

    const amended = await run(tools, "amendOrderRequest", { requestId: request.id, proof: GUEST, lines: [{ sku: "WRI-BP-BLU", quantity: 1 }] });
    expect(amended.request.delivery).toEqual(shown);
    const byOwner = await run(tools, "getRecentOrders", { customerId: "CUS-0001", proof: PROOF_0001 });
    expect(byOwner.openRequests[0]?.delivery.street).toBe("ul. Grunwaldzka 82");
    expect((await run(tools, "cancelOrderRequest", { requestId: request.id, proof: GUEST })).request.delivery).toEqual(shown);
    expect(JSON.stringify(await run(tools, "identifyCustomer", { company: "Baltic Print Sp. z o.o.", email: PROOF_0001 }))).not.toContain("Grunwaldzka");
  });

  test("refused for a new customer and for an account without an address, before anything is written", async () => {
    const { tools, deps } = setup();
    const missing: ToolRefusal = {
      code: "invalid_request",
      message: "Nie mamy adresu firmy, na który moglibyśmy wysłać tę prośbę. Proszę podać adres dostawy: ulicę z numerem, kod pocztowy i miasto.",
    };
    const newCustomer = { company: "Lipowa Studio", city: "Kraków", contactName: "Jan Nowak" };
    expect(await refusal(run(tools, "requestOrder", { newCustomer, proof: GUEST, lines: LINES, delivery: { accountAddress: true } }))).toEqual(missing);
    expect(await refusal(run(tools, "requestOrder", { customerId: "CUS-0002", proof: PROOF_0002, lines: LINES, delivery: { accountAddress: true } }))).toEqual(
      missing,
    );
    expect(await deps.orderRequests.list()).toEqual([]);
    expect(await deps.customers.list()).toHaveLength(3);
  });

  test("a typed address given later replaces the account's and clears the mark", async () => {
    const { tools } = setup();
    const { request } = await run(tools, "requestOrder", { customerId: "CUS-0001", proof: PROOF_0001, lines: LINES, delivery: { accountAddress: true } });
    const moved = await run(tools, "amendOrderRequest", { requestId: request.id, proof: PROOF_0001, delivery: DELIVERY });
    expect(moved.request.delivery).toEqual(DELIVERY);
    expect(moved.request).not.toHaveProperty("deliveryFromAccount");
  });
});

describe("delivery address and receipt", () => {
  const LINES = [{ sku: "PAP-A3-080", quantity: 2 }];
  const send = (tools: SalesTools, input: Partial<AgentTools["requestOrder"]["input"]> = {}) =>
    run(tools, "requestOrder", { customerId: "CUS-0001", proof: PROOF_0001, lines: LINES, delivery: DELIVERY, ...input });

  test("the address is stored trimmed, with the postal code written 00-000, apart from the account's city", async () => {
    const { tools } = setup();
    const { request } = await send(tools, {
      delivery: { recipient: "  Anna   Zielny ", street: " ul. Lipowa  12/3 ", postalCode: " 70 001 ", city: " Szczecin ", phone: " 600 100 200 " },
    });
    expect(request.customer).toEqual({ id: "CUS-0001", company: "Baltic Print Sp. z o.o.", city: "Gdańsk" });
    expect(request.delivery).toEqual({ recipient: "Anna Zielny", street: "ul. Lipowa 12/3", postalCode: "70-001", city: "Szczecin", phone: "600 100 200" });
    expect((await send(setup().tools, { delivery: { ...DELIVERY, postalCode: "70001" } })).request.delivery.postalCode).toBe("70-001");
  });

  test("a postal code that is not Polish is refused before anything is written", async () => {
    const { tools, deps } = setup();
    for (const postalCode of ["1500", "15-0011", "AB-123", "SW1A 1AA"]) {
      expect(await refusal(send(tools, { delivery: { ...DELIVERY, postalCode } }))).toEqual({
        code: "invalid_request",
        message: "Proszę sprawdzić kod pocztowy adresu dostawy: powinien mieć postać 00-000.",
      });
    }
    const newCustomer = { company: "Lipowa Studio", city: "Kraków", contactName: "Jan Nowak" };
    await refusal(send(tools, { customerId: undefined, newCustomer, proof: "jan.nowak@example.com", delivery: { ...DELIVERY, postalCode: "1" } }));
    expect(await deps.orderRequests.list()).toEqual([]);
    expect(await deps.customers.list()).toHaveLength(3);
  });

  test("the same lines to another address are another request; to the same address, written differently, the same one", async () => {
    const { tools, deps } = setup();
    const first = await send(tools);
    const again = await send(tools, { delivery: { ...DELIVERY, recipient: "anna zielny", postalCode: "70001" } });
    const elsewhere = await send(tools, { delivery: { ...DELIVERY, street: "ul. Lipowa 14" } });
    expect(again.request.id).toBe(first.request.id);
    expect(elsewhere.request.id).not.toBe(first.request.id);
    expect(await deps.orderRequests.list()).toHaveLength(2);
  });

  test("an account with a NIP gets a receipt only when the customer asks for one", async () => {
    const { tools } = setup();
    expect((await send(tools)).request.receipt).toBeUndefined();
    expect((await send(tools, { receipt: false, lines: [{ sku: "WRI-BP-BLU", quantity: 1 }] })).request.receipt).toBeUndefined();
    expect((await send(tools, { receipt: true, lines: [{ sku: "TON-LJ-BLK", quantity: 1 }] })).request.receipt).toBe(true);
  });

  test("a new address alone keeps the lines and totals, and staff see when it changed", async () => {
    const { tools, deps } = setup();
    const { request } = await send(tools);
    const moved = { recipient: "Magazyn", street: "ul. Portowa 3", postalCode: "81-337", city: "Gdynia" };
    const { request: amended, previousExpectedDate } = await run(tools, "amendOrderRequest", { requestId: request.id, proof: PROOF_0001, delivery: moved });

    expect(amended).toEqual({ ...request, delivery: moved, amendedAt: "2026-12-15T09:30:00.000Z", deliveryChangedAt: "2026-12-15T09:30:00.000Z" });
    expect(previousExpectedDate).toBe(request.expectedDate);
    expect(await refusal(run(tools, "amendOrderRequest", { requestId: request.id, proof: PROOF_0001, delivery: { ...moved, postalCode: "81337" } }))).toEqual({
      code: "invalid_request",
      message: "Ta prośba ma już ten adres dostawy.",
    });
    expect(await refusal(run(tools, "amendOrderRequest", { requestId: request.id, proof: PROOF_0001 }))).toEqual({
      code: "invalid_request",
      message: "Proszę podać produkty do dopisania do prośby albo nowy adres dostawy.",
    });

    const both = await run(tools, "amendOrderRequest", { requestId: request.id, proof: PROOF_0001, lines: [{ sku: "WRI-BP-BLU", quantity: 1 }], delivery: DELIVERY });
    expect(both.request).toMatchObject({ delivery: DELIVERY, lines: [{ sku: "PAP-A3-080" }, { sku: "WRI-BP-BLU" }] });
    expect(await deps.orderRequests.list()).toHaveLength(1);
  });

  test("adding lines alone leaves the address and deliveryChangedAt alone", async () => {
    const { tools } = setup();
    const { request } = await send(tools);
    const { request: amended } = await run(tools, "amendOrderRequest", { requestId: request.id, proof: PROOF_0001, lines: [{ sku: "WRI-BP-BLU", quantity: 1 }] });
    expect(amended.delivery).toEqual(DELIVERY);
    expect(amended).not.toHaveProperty("deliveryChangedAt");
  });
});

describe("amendOrderRequest", () => {
  async function sent() {
    const context = setup();
    const { request } = await run(context.tools, "requestOrder", {
      delivery: DELIVERY,
      customerId: "CUS-0003",
      proof: PROOF_0003,
      lines: [{ sku: "PAP-A3-080", quantity: 10 }],
    });
    return { ...context, request };
  }

  test("adds a line to the customer's open request, and a line that has to be brought in moves the whole request", async () => {
    const { tools, deps, request } = await sent();
    expect(request).toMatchObject({ expectedDate: "2026-12-15", deliveryDate: "2026-12-16", total: 389 });

    const { request: amended, previousExpectedDate } = await run(tools, "amendOrderRequest", {
      requestId: "or-aaaaaa",
      proof: "office@cus-0003.example.com",
      lines: [{ sku: "TON-LJ-BLK", quantity: 2 }],
    });
    expect(previousExpectedDate).toBe("2026-12-15");

    expect(amended).toEqual({
      ...request,
      lines: [
        ...request.lines,
        {
          sku: "TON-LJ-BLK",
          name: "Laser toner cartridge, black",
          namePl: "Toner laserowy, czarny",
          unitPl: "szt.",
          quantity: 2,
          unitPrice: 189,
          fromStock: 0,
          toOrder: 2,
          toOrderSource: "planned_restock",
          addedAt: "2026-12-15T09:30:00.000Z",
        },
      ],
      total: 767,
      totalGross: 943.41,
      // The planned toner delivery arrives on the 22nd and ships on the 23rd; 24 to 26 December are holidays and a weekend.
      expectedDate: "2026-12-23",
      deliveryDate: "2026-12-28",
      amendedAt: "2026-12-15T09:30:00.000Z",
    });
    expect(await deps.orderRequests.list()).toEqual([{ ...amended, contact: { name: "Anna Zielny", email: "office@cus-0003.example.com" }, click: expect.any(String), version: 1 }]);
    expect(await deps.inventory.listRequests()).toEqual([]);
  });

  test("lines added in one call share one addedAt, equal to the request's amendedAt", async () => {
    const { tools, request } = await sent();
    const { request: amended } = await run(tools, "amendOrderRequest", {
      requestId: request.id,
      proof: PROOF_0003,
      lines: [
        { sku: "WRI-BP-BLU", quantity: 1 },
        { sku: "TON-LJ-BLK", quantity: 1 },
      ],
    });
    const added = amended.lines.filter((line) => line.addedAt !== undefined);
    expect(added.map((line) => line.sku)).toEqual(["WRI-BP-BLU", "TON-LJ-BLK"]);
    expect(amended.amendedAt).toBeDefined();
    for (const line of added) expect(line.addedAt).toBe(amended.amendedAt);
    expect(amended.lines.filter((line) => line.addedAt === amended.amendedAt)).toHaveLength(2);
  });

  test("a line from stock keeps the date", async () => {
    const { tools, request } = await sent();
    const { request: amended, previousExpectedDate } = await run(tools, "amendOrderRequest", {
      requestId: request.id,
      proof: PROOF_0003,
      lines: [{ sku: "WRI-BP-BLU", quantity: 2 }],
    });
    expect(previousExpectedDate).toBe(amended.expectedDate);
    expect(amended).toMatchObject({ expectedDate: "2026-12-15", deliveryDate: "2026-12-16", total: 467, totalGross: 574.41 });
    expect(amended.lines.map((line) => [line.sku, line.addedAt])).toEqual([
      ["PAP-A3-080", undefined],
      ["WRI-BP-BLU", "2026-12-15T09:30:00.000Z"],
    ]);
  });

  test("refuses another customer's proof, an unknown id, products already on the request and lines that cannot be supplied, and changes nothing", async () => {
    const { tools, deps, request } = await sent();
    const before = await deps.orderRequests.list();
    const amend = (input: Partial<AgentTools["amendOrderRequest"]["input"]>) =>
      refusal(run(tools, "amendOrderRequest", { requestId: request.id, proof: PROOF_0003, lines: [{ sku: "WRI-BP-BLU", quantity: 1 }], ...input }));

    expect(await amend({ proof: PROOF_0001 })).toEqual(REQUEST_PROOF_REQUIRED);
    expect(await amend({ proof: "Copperline Law Partners" })).toEqual(REQUEST_PROOF_REQUIRED);
    expect(await amend({ requestId: "OR-404" })).toEqual({ code: "not_found", message: "Nie znaleźliśmy prośby o zamówienie o tym numerze." });
    expect(await amend({ lines: [{ sku: "pap-a3-080", quantity: 5 }] })).toEqual({
      code: "invalid_request",
      message:
        "Papier ksero A3 80 g, biały jest już w tej prośbie. Dopisać można tylko nowe produkty; aby zmienić ilość, trzeba wycofać tę prośbę i wysłać nową z poprawionymi ilościami.",
    });
    expect(await amend({ lines: [{ sku: "NOPE-1", quantity: 1 }] })).toMatchObject({ code: "unknown_product" });
    expect(await amend({ lines: [{ sku: "WRI-BP-BLU", quantity: 26 }] })).toEqual({
      code: "cannot_supply",
      message: "Długopis, niebieski: możemy dostarczyć najwyżej 25 (pudełko (50 szt.)); reszty nie da się zamówić u dostawcy.",
    });
    expect(
      await amend({
        lines: [
          { sku: "WRI-BP-BLU", quantity: 1 },
          { sku: "WRI-BP-BLU", quantity: 2 },
        ],
      }),
    ).toMatchObject({ code: "invalid_request" });
    expect(await deps.orderRequests.list()).toEqual(before);
  });

  test("refuses a request staff decided or the customer withdrew", async () => {
    const lines = [{ sku: "WRI-BP-BLU", quantity: 1 }];
    const cases = [
      ["accepted", "Ta prośba została już przyjęta przez Northdesk, więc nie można jej zmienić w czacie. Prosimy o kontakt z działem sprzedaży."],
      ["rejected", "Ta prośba została już rozpatrzona przez Northdesk, więc nie można jej zmienić."],
      ["cancelled", "Ta prośba została wycofana, więc nie można jej zmienić. Możemy wysłać nową prośbę."],
    ] as const;
    for (const [status, message] of cases) {
      const { tools, deps, request } = await sent();
      if (status === "cancelled") await deps.orderRequests.cancel(request.id, new Date());
      else await deps.orderRequests.decide(request.id, status, new Date());
      expect(await refusal(run(tools, "amendOrderRequest", { requestId: request.id, proof: PROOF_0003, lines }))).toEqual({
        code: "invalid_request",
        message,
      });
      expect((await deps.orderRequests.list())[0]).toMatchObject({ status, lines: request.lines });
      expect((await deps.orderRequests.list())[0]?.amendedAt).toBeUndefined();
    }
  });

  test("its schema needs a proof and 1 to 20 lines", async () => {
    const { tools } = setup();
    const schema = asSchema(tools.amendOrderRequest.inputSchema);
    const valid = async (input: unknown) => (await schema.validate!(input)).success;
    const lines = [{ sku: "WRI-BP-BLU", quantity: 1 }];
    expect(await valid({ requestId: "OR-AAAAAA", proof: PROOF_0003, lines })).toBe(true);
    expect(await valid({ requestId: "OR-AAAAAA", lines })).toBe(false);
    expect(await valid({ requestId: "OR-AAAAAA", proof: PROOF_0003, lines: [] })).toBe(false);
    expect(await valid({ requestId: "OR-AAAAAA", proof: PROOF_0003, lines: [{ sku: "WRI-BP-BLU", quantity: 0 }] })).toBe(false);
    expect(await valid({ requestId: "OR-AAAAAA", proof: PROOF_0003, lines: Array.from({ length: 21 }, () => lines[0]) })).toBe(false);
  });
});

describe("cancelOrderRequest", () => {
  async function sent() {
    const context = setup();
    const { request } = await run(context.tools, "requestOrder", {
      delivery: DELIVERY,
      customerId: "CUS-0003",
      proof: PROOF_0003,
      lines: [{ sku: "PAP-A3-080", quantity: 2 }],
    });
    return { ...context, request };
  }

  test("withdraws the customer's own open request, with the proof, and a new identical one can be sent", async () => {
    const { tools, deps, request } = await sent();
    const { request: cancelled } = await run(tools, "cancelOrderRequest", { requestId: "or-aaaaaa", proof: "office@cus-0003.example.com" });
    expect(cancelled).toEqual({ ...request, status: "cancelled", decidedAt: "2026-12-15T09:30:00.000Z" });
    expect((await deps.orderRequests.list())[0]?.status).toBe("cancelled");

    const again = await run(tools, "requestOrder", { delivery: DELIVERY, customerId: "CUS-0003", proof: PROOF_0003, lines: [{ sku: "PAP-A3-080", quantity: 2 }] });
    expect(again.request.id).toBe("OR-AAAAAB");
  });

  test("refuses another customer's proof, an unknown id and a request staff already decided", async () => {
    const { tools, deps } = await sent();
    expect(await refusal(run(tools, "cancelOrderRequest", { requestId: "OR-AAAAAA", proof: PROOF_0001 }))).toEqual(REQUEST_PROOF_REQUIRED);
    expect(await refusal(run(tools, "cancelOrderRequest", { requestId: "OR-404", proof: PROOF_0003 }))).toEqual({
      code: "not_found",
      message: "Nie znaleźliśmy prośby o zamówienie o tym numerze.",
    });
    await deps.orderRequests.decide("OR-AAAAAA", "accepted", new Date());
    expect((await refusal(run(tools, "cancelOrderRequest", { requestId: "OR-AAAAAA", proof: PROOF_0003 })))?.code).toBe("invalid_request");
    expect((await deps.orderRequests.list())[0]?.status).toBe("accepted");
  });

  test("needs a proof", async () => {
    const { tools } = setup();
    const schema = asSchema(tools.cancelOrderRequest.inputSchema);
    expect((await schema.validate!({ requestId: "OR-AAAAAA" })).success).toBe(false);
    expect((await schema.validate!({ requestId: "OR-AAAAAA", proof: PROOF_0003 })).success).toBe(true);
  });

  test("its schema bounds lines and quantities", async () => {
    const { tools } = setup();
    const schema = asSchema(tools.requestOrder.inputSchema);
    const valid = async (lines: unknown) => (await schema.validate!({ delivery: DELIVERY, customerId: "CUS-0001", proof: PROOF_0001, lines })).success;
    expect((await schema.validate!({ delivery: DELIVERY, customerId: "CUS-0001", lines: [{ sku: "PAP-A3-080", quantity: 1 }] })).success).toBe(false);
    expect(await valid([{ sku: "PAP-A3-080", quantity: 1 }])).toBe(true);
    expect(await valid([])).toBe(false);
    expect(await valid([{ sku: "PAP-A3-080", quantity: 0 }])).toBe(false);
    expect(await valid([{ sku: "PAP-A3-080", quantity: -1 }])).toBe(false);
    expect(await valid(Array.from({ length: 21 }, () => ({ sku: "PAP-A3-080", quantity: 1 })))).toBe(false);
  });
});

test("every execution is traced with tool, input, duration and outcome", async () => {
  const { tools, traces } = setup();

  await run(tools, "findProducts", { query: "pens" });
  await run(tools, "identifyCustomer", { company: "Copperline" });
  await expect(run(tools, "getRecentOrders", { customerId: "CUS-0003", proof: "nope" })).rejects.toThrow();

  expect(traces).toEqual([
    { tool: "findProducts", input: { query: "pens" }, durationMs: expect.any(Number), ok: true },
    { tool: "identifyCustomer", input: { company: "Copperline" }, durationMs: expect.any(Number), ok: true },
    { tool: "getRecentOrders", input: { customerId: "CUS-0003", proof: "nope" }, durationMs: expect.any(Number), ok: false },
  ]);
});

describe("nothing a chat tool returns carries warehouse internals or customer secrets", () => {
  const FORBIDDEN_KEYS = new Set(["onHand", "reserved", "shortfall", "lastCountedAt", "taxId", "email", "phone", "contact", "address"]);

  function realDeps(): AgentDeps {
    return inMemory({
      inventory: createMemoryInventory(PRODUCTS, STOCK),
      customers: createMemoryCustomers(CUSTOMERS),
      orders: createMemoryOrders(ORDERS),
      patterns: createMemoryPurchasePatterns([...ORDERS, ...ORDER_ARCHIVE]),
      supply: createMemorySupply(SUPPLY, SUBSTITUTES),
      orderRequests: createMemoryOrderRequests(),
    });
  }

  function keysOf(value: unknown, found = new Set<string>()): Set<string> {
    if (Array.isArray(value)) for (const item of value) keysOf(item, found);
    else if (value && typeof value === "object") {
      for (const [key, inner] of Object.entries(value)) {
        found.add(key);
        keysOf(inner, found);
      }
    }
    return found;
  }

  test("alternatives on the real data are the hand-written substitutes only", async () => {
    const tools = createTools(realDeps(), undefined, new Date("2026-12-17T10:00:00Z"));
    const paper = await run(tools, "checkAvailability", { product: "papier A4", quantity: 30 });
    expect(paper.alternatives?.map((item) => item.sku)).toEqual(["PAP-A4-R80"]);
    const toner = await run(tools, "checkAvailability", { product: "toner czarny standardowy", quantity: 15 });
    expect(toner.alternatives).toEqual([]);
    expect(toner.orderOption?.expectedDate).toBe("2026-12-30");
  });

  test("role-play regressions on the real data, on 2026-12-17", async () => {
    const tools = createTools(realDeps(), undefined, new Date("2026-12-17T10:00:00Z"));
    // A delivery arriving today is received first: nothing ships today with nothing on the shelf.
    expect(await run(tools, "checkAvailability", { product: "papier A4", quantity: 30 })).toMatchObject({
      status: "out_of_stock",
      availableNow: 0,
      shipDate: "2026-12-18",
      deliveryDate: "2026-12-21",
      total: 567,
      totalGross: 697.41,
      product: { restock: { date: "2026-12-18" } },
    });
    // Ten of what is sold in boxes of 50 is ten boxes; the tool says how it is sold.
    expect((await run(tools, "checkAvailability", { product: "długopis niebieski", quantity: 10 })).product).toMatchObject({
      unitPl: "pudełko (50 szt.)",
      piecesPerUnit: 50,
    });
    // No delivery is promised for a holiday or a weekend.
    const { matches } = await run(tools, "findProducts", { query: "papier" });
    const everything = await Promise.all(
      PRODUCTS.map((product) => run(tools, "checkAvailability", { product: product.sku, quantity: 10_000 })),
    );
    const dates = [
      ...matches.flatMap((item) => item.restock?.date ?? []),
      ...everything.flatMap((result) => [result.shipDate, result.deliveryDate, result.product?.restock?.date].flatMap((date) => date ?? [])),
    ];
    expect(dates.length).toBeGreaterThan(20);
    for (const date of dates) expect([date, isWorkingDay(date)]).toEqual([date, true]);
    // The lever-arch file's only pairing was one account's habit.
    expect((await run(tools, "suggestAddOns", { skus: ["FIL-LA-A450"] })).suggestions).toEqual([]);
    for (const product of PRODUCTS) {
      const { suggestions } = await run(tools, "suggestAddOns", { skus: [product.sku] });
      for (const suggestion of suggestions) {
        const sellable = suggestion.product.available > 0 || (suggestion.reason === "fits_device" && suggestion.shipDate !== undefined);
        expect([product.sku, sellable]).toEqual([product.sku, true]);
      }
    }
  });

  test("on the real data, for every tool", async () => {
    const tools = createTools(realDeps(), undefined, new Date("2026-12-17T10:00:00Z"));
    const owner = CUSTOMERS.find((customer) => customer.id === "CUS-0000");
    if (!owner) throw new Error("the data has CUS-0000");
    const outputs: unknown[] = [];

    for (const product of PRODUCTS) {
      outputs.push(await run(tools, "findProducts", { query: product.namePl }));
      outputs.push(await run(tools, "checkAvailability", { product: product.sku }));
      outputs.push(await run(tools, "checkAvailability", { product: product.sku, quantity: 1 }));
      outputs.push(await run(tools, "checkAvailability", { product: product.sku, quantity: 5000 }));
      outputs.push(await run(tools, "suggestAddOns", { skus: [product.sku], customerId: owner.id, proof: owner.contact.email }));
      if (product.cartridgeCode) outputs.push(await run(tools, "findCompatible", { cartridgeCode: product.cartridgeCode }));
    }
    for (const device of ["Brother HL-L2350DW", "Brother HL-L3210CW", "Canon PIXMA TS3150", "Epson L355", "HP M404dn", "brother"]) {
      outputs.push(await run(tools, "findCompatible", { device }));
    }
    for (const words of ["papier", "toner", "koperty", "ryz papieru", "segregatory", "nic takiego"]) {
      outputs.push(await run(tools, "checkAvailability", { product: words, quantity: 10 }));
    }
    for (const customer of CUSTOMERS) {
      outputs.push(await run(tools, "identifyCustomer", { company: customer.company, taxId: customer.taxId }));
      outputs.push(await run(tools, "identifyCustomer", { contactName: customer.contact.name }));
      outputs.push(await run(tools, "getRecentOrders", { customerId: customer.id, proof: customer.contact.email, limit: 10 }));
    }
    outputs.push(await run(tools, "identifyCustomer", { company: "Baltic Print" }));
    outputs.push(
      await run(tools, "requestOrder", {
        delivery: DELIVERY,
        customerId: owner.id,
        proof: owner.contact.email,
        lines: [
          { sku: "PAP-A4-080", quantity: 30 },
          { sku: "TON-LJ-BLX", quantity: 5 },
          { sku: "DSK-STA-246", quantity: 12 },
        ],
      }),
    );
    const sent = outputs.at(-1) as AgentTools["requestOrder"]["output"];
    expect(sent.request.id).toMatch(/^OR-[A-Z2-7]{6}$/);
    outputs.push(
      await run(tools, "amendOrderRequest", {
        requestId: sent.request.id,
        proof: owner.contact.email,
        lines: [{ sku: "ENV-BOX-M", quantity: 2 }],
      }),
    );
    outputs.push(await run(tools, "cancelOrderRequest", { requestId: sent.request.id, proof: owner.contact.email }));
    for (const words of ["papier A5", "długopis zielony", "linijka"]) {
      outputs.push(await run(tools, "checkAvailability", { product: words, quantity: 3 }));
      outputs.push(await run(tools, "findProducts", { query: words }));
    }

    expect(outputs.length).toBeGreaterThan(400);
    // A request carries the contact its sender gave in the chat, here the owner's registered e-mail; nothing
    // else of an account comes back.
    expect(sent.request.contact).toEqual({ email: owner.contact.email });
    const withoutRequestContact: unknown = JSON.parse(
      JSON.stringify(outputs, function (this: Record<string, unknown>, key, value) {
        return key === "contact" && "verification" in this ? undefined : value;
      }),
    );
    const keys = keysOf(withoutRequestContact);
    expect([...keys].filter((key) => FORBIDDEN_KEYS.has(key))).toEqual([]);
    const text = JSON.stringify(withoutRequestContact);
    for (const customer of CUSTOMERS) {
      expect(text).not.toContain(customer.taxId);
      expect(text).not.toContain(customer.contact.email);
      if (customer.address) expect(text).not.toContain(customer.address.street);
    }
  });
});
