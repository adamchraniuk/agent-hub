import northdesk from "./recorded/northdesk.json";

type Chunk = Record<string, unknown> & { type: string };
interface Product { sku: string; name: string; namePl: string; category: string; unit: string; unitPl: string; unitPrice: number; unitPriceGross: number; available: number; restock?: { date: string; quantity: number } }
interface Line { sku: string; quantity: number }

const RATE = 0.23;
const SHIPS = "2027-01-04";
const LATER = "2027-01-12";
const paper = northdesk.checkAvailability.output.product;
const PRODUCTS: Product[] = [
  { ...paper, available: 40, restock: undefined },
  { sku: "TON-LIRA-200", name: "Black toner for the printer Lira 200", namePl: "Toner czarny do drukarki Lira 200", category: "Toner", unit: "piece", unitPl: "szt.", unitPrice: 189, unitPriceGross: 232.47, available: 1 },
  { sku: "SEG-A4-75", name: "Lever arch file A4, 75 mm", namePl: "Segregator A4, 75 mm", category: "Filing", unit: "piece", unitPl: "szt.", unitPrice: 12.9, unitPriceGross: 15.87, available: 120 },
];
const SUBSTITUTE: Product = { sku: "TON-LIRA-200Z", name: "Compatible toner Lira 200", namePl: "Toner zgodny Lira 200", category: "Toner", unit: "piece", unitPl: "szt.", unitPrice: 129, unitPriceGross: 158.67, available: 14 };
const FIRST: Record<string, number> = { "PAP-A4-080": 30, "TON-LIRA-200": 3, "SEG-A4-75": 20 };
const round = (sum: number) => Math.round(sum * 100) / 100;
const CUSTOMER = { id: "CUS-0031", company: "Studio Trzmiel", city: "Warszawa" };
const PROOF = "biuro@trzmiel.example";
const DELIVERY = { recipient: "Studio Trzmiel", street: "ul. Ulowa 14", postalCode: "00-013", city: "Warszawa" };

/** The products with a quantity in a sentence of the window: "Toner czarny: 5 szt.; Segregator: 2 szt." */
const linesIn = (text: string): Line[] => PRODUCTS.flatMap(({ sku, name, namePl }) => {
  const at = [namePl, name].map((one) => text.indexOf(`${one}: `)).find((one) => one >= 0);
  const quantity = at === undefined ? NaN : parseInt(text.slice(at).split(": ")[1]!, 10);
  return Number.isNaN(quantity) ? [] : [{ sku, quantity }];
});

const check = (sku: string, quantity: number) => {
  const product = PRODUCTS.find((one) => one.sku === sku)!;
  const now = Math.min(quantity, product.available);
  const missing = quantity - now;
  const total = round(quantity * product.unitPrice);
  return {
    status: !missing ? "available" : now ? "partial" : "out_of_stock", requestedQuantity: quantity, product, availableNow: now, missing, total, totalGross: round(total * (1 + RATE)), vatRate: RATE,
    shipDate: missing ? LATER : SHIPS, deliveryDate: missing ? "2027-01-13" : "2027-01-05",
    ...(missing && { orderOption: { quantity: missing, source: "supplier_order", expectedDate: LATER } }), ...(missing && sku === "TON-LIRA-200" && { alternatives: [SUBSTITUTE] }),
  };
};

const requestOf = (id: string, lines: Line[], over: object = {}) => {
  const all = lines.map(({ sku, quantity }) => {
    const { product, availableNow, missing } = check(sku, quantity);
    return { sku, name: product.name, namePl: product.namePl, unitPl: product.unitPl, quantity, unitPrice: product.unitPrice, fromStock: availableNow, toOrder: missing, ...(missing && { toOrderSource: "supplier_order" }) };
  });
  const total = round(all.reduce((sum, line) => sum + line.quantity * line.unitPrice, 0));
  return { id, customer: CUSTOMER, contact: { name: "Ola Trzmiel", email: PROOF }, verification: "registered_email", delivery: DELIVERY, lines: all, total, totalGross: round(total * (1 + RATE)), expectedDate: all.some((line) => line.toOrder) ? LATER : SHIPS, deliveryDate: "2027-01-13", status: "open", createdAt: "2026-12-30T10:15:00.000Z", ...over };
};

const past = (id: string, placedAt: string, status: string, lines: Line[]) => {
  const { lines: all, total } = requestOf(id, lines);
  return { id, customerId: CUSTOMER.id, placedAt, status, lines: all.map(({ sku, name, namePl, quantity, unitPrice }) => ({ sku, name, namePl, quantity, unitPrice })), total };
};

const call = (toolCallId: string, toolName: string, input: unknown): Chunk => ({ type: "tool-input-available", toolCallId, toolName, input });
const result = (toolCallId: string, output: unknown): Chunk => ({ type: "tool-output-available", toolCallId, output });
const step = (...chunks: Chunk[]): Chunk[] => [{ type: "start-step" }, ...chunks, { type: "finish-step" }];
const asked = (id: string): Chunk => ({ type: "tool-approval-request", approvalId: `approval-${id}`, toolCallId: id });

/** Answers about a fictional shop of three products: an offer, an order of what a sentence names, its change, its withdrawal and the history. */
export function shopAnswer(text: string, turn: number, say: (text: string) => Chunk[]): Chunk[] | null {
  const lines = linesIn(text);
  const id = `shop-${turn}`;
  const request = /OR-\w+/.exec(text)?.[0] ?? "OR-TRZMI3";
  if (/zamawiam|want to order/i.test(text) && lines.length) return step(
    call(`${id}-who`, "identifyCustomer", { email: PROOF }), result(`${id}-who`, { status: "verified", customer: CUSTOMER }),
    call(id, "requestOrder", { customerId: CUSTOMER.id, proof: PROOF, lines, delivery: DELIVERY, ...(/paragon|receipt/.test(text) && { receipt: true }) }), asked(id));
  if (/wycofaj|withdraw/i.test(text)) return [...step(call(id, "cancelOrderRequest", { requestId: request, proof: PROOF }), result(id, { request: requestOf(request, [{ sku: "SEG-A4-75", quantity: 40 }], { status: "cancelled" }) })), ...say("Prośba jest wycofana.")];
  if (/dorzuć/i.test(text)) return step(call(id, "amendOrderRequest", { requestId: request, proof: PROOF, lines: [{ sku: "TON-LIRA-200", quantity: 1 }] }), asked(id));
  if (/ostatnie zamówienia|recent orders/i.test(text)) return [...step(call(id, "getRecentOrders", { customerId: CUSTOMER.id, proof: PROOF }), result(id, {
    customer: CUSTOMER, openRequests: [requestOf("OR-TRZMI2", [{ sku: "SEG-A4-75", quantity: 40 }], { createdAt: "2026-12-28T09:00:00.000Z" })],
    orders: [past("ORD-2118", "2026-12-18", "shipped", [{ sku: "PAP-A4-080", quantity: 20 }]), past("ORD-2097", "2026-11-20", "delivered", [{ sku: "SEG-A4-75", quantity: 10 }, { sku: "TON-LIRA-200", quantity: 1 }]), past("ORD-2064", "2026-10-02", "cancelled", [{ sku: "TON-LIRA-200", quantity: 2 }])],
  })), ...say("To są ostatnie zamówienia firmy.")];
  if (/przegląd oferty/i.test(text)) return [...step(
    call(`${id}a`, "findProducts", { query: "papier" }), result(`${id}a`, { matches: PRODUCTS }), call(`${id}b`, "findCompatible", { device: "Lira 200" }), result(`${id}b`, { status: "suggested", device: "Lira 200", cartridgeCodes: ["LR-200"], notCarried: [], products: [PRODUCTS[1], SUBSTITUTE] }),
    call(`${id}c`, "suggestAddOns", { skus: ["PAP-A4-080"] }), result(`${id}c`, { context: "product", basket: [], customerHistory: "no_proof", suggestions: [{ product: PRODUCTS[2], reason: "bought_together" }] })), ...say("To jest nasza oferta.")];
  const wanted = lines.length ? lines : /papier.+toner.+segregator/i.test(text) ? PRODUCTS.map(({ sku }) => ({ sku, quantity: FIRST[sku]! })) : [];
  if (!wanted.length) return null;
  return [...step(...wanted.flatMap(({ sku, quantity }, i) => [call(`${id}-${i}`, "checkAvailability", { product: sku, quantity }), result(`${id}-${i}`, { ...check(sku, quantity), ...(/bez stawki/.test(text) && { vatRate: undefined }) })])), ...say("Sprawdziłem te produkty.")];
}

/** What the agent returns after a click on the card of such an order. */
export function shopResult(tool: string, input: { requestId?: string; lines?: Line[]; receipt?: boolean }): unknown {
  return tool === "requestOrder"
    ? { request: requestOf("OR-TRZMI3", input.lines!, input.receipt ? { receipt: true } : {}) }
    : { request: requestOf(input.requestId!, [{ sku: "SEG-A4-75", quantity: 40 }, ...input.lines!], { amendedAt: "2026-12-30T11:00:00.000Z" }), previousExpectedDate: SHIPS };
}
