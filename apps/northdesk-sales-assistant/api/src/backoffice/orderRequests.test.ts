import { describe, expect, test } from "bun:test";
import type { CustomerRef } from "../../../shared/types.ts";
import { CLOCK } from "../core/tokens.ts";
import { openApp } from "../testing/app.ts";
import { countingBytes, createDeps, PRODUCTS, STOCK, SUPPLY } from "../agent/fixtures.ts";
import type { AvailabilityContext } from "./availability.ts";
import { stored } from "../core/stored.ts";
import { createMemoryInventory, createMemoryOrderRequests, createMemorySupply, inventoryInMemory } from "./memory.ts";
import { draftAmendment, draftOrderRequest, findOpenDuplicate, MAX_ORDER_LINES, sameLines } from "./orderRequests.ts";
import { parseRefusal, Refusal } from "./refusal.ts";
import { BACKOFFICE } from "./tokens.ts";
import type { OrderRequestDraft } from "./types.ts";

const CUSTOMER: CustomerRef = { id: "CUS-0001", company: "Baltic Print Sp. z o.o.", city: "Gdańsk" };
const SENDER = {
  contact: { name: "Anna Zielny", email: "office@cus-0001.example.com" },
  verification: "registered_email",
  delivery: { recipient: "Anna Zielny", street: "ul. Lipowa 12/3", postalCode: "15-001", city: "Białystok" },
} as const;

function requestDraft(...args: Parameters<typeof draftOrderRequest>): OrderRequestDraft {
  return { ...draftOrderRequest(...args), ...SENDER };
}
// Tuesday 2026-12-15.
const TODAY = "2026-12-15";

function line(...[sku, name, namePl, unitPl, quantity, unitPrice, fromStock, toOrder, piecesPerUnit]: [string, string, string, string, number, number, number, number, number?]) {
  return { sku, name, namePl, unitPl, ...(piecesPerUnit && { piecesPerUnit }), quantity, unitPrice, fromStock, toOrder };
}

function brought(source: "planned_restock" | "supplier_order", drafted: ReturnType<typeof line>) {
  return { ...drafted, toOrderSource: source };
}

function setup() {
  const inventory = createMemoryInventory(PRODUCTS, STOCK);
  const supply = createMemorySupply(SUPPLY);
  const context: AvailabilityContext = {
    catalogue: inventory.list(),
    terms: (sku) => supply.terms(sku),
    substitutes: () => [],
    today: TODAY,
  };
  return { inventory, context };
}

describe("drafting an order request", () => {
  test("each line is split into stock and what has to be brought in, with exact totals and the latest date", () => {
    const { inventory, context } = setup();

    const draft = draftOrderRequest(
      CUSTOMER,
      [
        { sku: "pap-a3-080", quantity: 30 },
        { sku: "PAP-A4-080", quantity: 7 },
        { sku: "TON-LJ-BLK", quantity: 2 },
        { sku: "WRI-BP-BLU", quantity: 25 },
      ],
      inventory,
      context,
    );

    expect(draft).toEqual({
      customer: CUSTOMER,
      lines: [
        line("PAP-A3-080", "Copy paper A3 80 g, white", "Papier ksero A3 80 g, biały", "ryza (500 ark.)", 30, 38.9, 30, 0),
        brought("supplier_order", line("PAP-A4-080", "Copy paper A4 80 g, white", "Papier ksero A4 80 g, biały", "ryza (500 ark.)", 7, 18.9, 0, 7)),
        brought("planned_restock", line("TON-LJ-BLK", "Laser toner cartridge, black", "Toner laserowy, czarny", "szt.", 2, 189, 0, 2)),
        line("WRI-BP-BLU", "Ballpoint pen, blue", "Długopis, niebieski", "pudełko (50 szt.)", 25, 39, 25, 0, 50),
      ],
      // 1167 + 132.30 + 378 + 975
      total: 2652.3,
      totalGross: 3262.33,
      // Paper: from the supplier in 3 working days (Friday 18), shipped Monday 21. Toner: the planned
      // delivery arrives on Tuesday 22 and ships on Wednesday 23, so the whole request ships then.
      expectedDate: "2026-12-23",
      // Thursday 24 and Friday 25 are holidays.
      deliveryDate: "2026-12-28",
    });
  });

  test("a request entirely from stock ships today", () => {
    const { inventory, context } = setup();
    expect(draftOrderRequest(CUSTOMER, [{ sku: "PAP-A3-080", quantity: 1 }], inventory, context).expectedDate).toBe(TODAY);
  });

  test("refuses with a customer-safe Polish message and a code, never with a SKU", () => {
    const { inventory, context } = setup();
    const refusal = (lines: { sku: string; quantity: number }[]) => {
      try {
        draftOrderRequest(CUSTOMER, lines, inventory, context);
      } catch (error) {
        if (!(error instanceof Refusal)) throw error;
        expect(parseRefusal(error.message)).toEqual(error.refusal);
        expect(error.refusal.message).not.toMatch(/[A-Z]{3}-[A-Z0-9]+-[A-Z0-9]+/);
        return error.refusal;
      }
      throw new Error("expected a refusal");
    };

    expect(refusal([{ sku: "NOPE-1", quantity: 1 }])).toEqual({
      code: "unknown_product",
      message: "Nie znaleźliśmy tego produktu w katalogu Northdesk.",
    });
    for (const quantity of [0, -3, 1.5, 10_001]) {
      expect(refusal([{ sku: "PAP-A3-080", quantity }])).toEqual({
        code: "invalid_request",
        message: "Ilość dla pozycji Papier ksero A3 80 g, biały musi być liczbą całkowitą od 1 do 10 000.",
      });
    }
    expect(refusal([]).code).toBe("invalid_request");
    expect(refusal(Array.from({ length: MAX_ORDER_LINES + 1 }, () => ({ sku: "PAP-A3-080", quantity: 1 }))).message).toContain(
      "najwyżej 20 produktów",
    );
    expect(refusal([{ sku: "PAP-A3-080", quantity: 1 }, { sku: "pap-a3-080", quantity: 2 }]).message).toContain("dwa razy");
    // Pens are not orderable: 25 can be sold, 26 cannot.
    expect(refusal([{ sku: "WRI-BP-BLU", quantity: 26 }])).toEqual({
      code: "cannot_supply",
      message: "Długopis, niebieski: możemy dostarczyć najwyżej 25 (pudełko (50 szt.)); reszty nie da się zamówić u dostawcy.",
    });
  });

  test("a product that is not orderable and not in stock cannot be requested at all", () => {
    const { context } = setup();
    const inventory = createMemoryInventory(PRODUCTS, STOCK.map((row) => (row.sku === "WRI-BP-BLU" ? { ...row, onHand: 5 } : row)));
    expect(() => draftOrderRequest(CUSTOMER, [{ sku: "WRI-BP-BLU", quantity: 1 }], inventory, { ...context, catalogue: inventory.list() })).toThrow(
      "Długopis, niebieski: brak na stanie i nie można zamówić u dostawcy.",
    );
  });
});

describe("amending a sent request", () => {
  const AT = new Date("2026-12-15T12:00:00Z");

  function sent(lines = [{ sku: "PAP-A3-080", quantity: 2 }]) {
    const { inventory, context } = setup();
    const store = createMemoryOrderRequests(countingBytes());
    const request = store.add(requestDraft(CUSTOMER, lines, inventory, context), new Date("2026-12-15T10:00:00Z"));
    return { inventory, context, store, request };
  }

  test("keeps the sent lines, marks the new ones and recomputes totals and dates from the latest line", () => {
    const { inventory, context, request } = sent();

    const amendment = draftAmendment(request, [{ sku: "PAP-A4-080", quantity: 7 }], inventory, context, AT);

    expect(amendment).toEqual({
      lines: [
        ...request.lines,
        {
          ...brought("supplier_order", line("PAP-A4-080", "Copy paper A4 80 g, white", "Papier ksero A4 80 g, biały", "ryza (500 ark.)", 7, 18.9, 0, 7)),
          addedAt: "2026-12-15T12:00:00.000Z",
        },
      ],
      // 77.80 + 132.30
      total: 210.1,
      totalGross: 258.42,
      expectedDate: "2026-12-21",
      deliveryDate: "2026-12-22",
    });
  });

  test("refuses more than 20 lines in all, a product already on the request and an unknown one", () => {
    const { inventory, context, request } = sent();
    const full = { ...request, lines: Array.from({ length: MAX_ORDER_LINES - 1 }, (_, index) => ({ ...request.lines[0]!, sku: `X-${index}` })) };
    const refused = (run: () => unknown) => {
      try {
        run();
      } catch (error) {
        return error instanceof Refusal ? error.refusal : error;
      }
      throw new Error("expected a refusal");
    };

    expect(draftAmendment(full, [{ sku: "WRI-BP-BLU", quantity: 1 }], inventory, context, AT).lines).toHaveLength(MAX_ORDER_LINES);
    expect(
      refused(() =>
        draftAmendment(full, [{ sku: "WRI-BP-BLU", quantity: 1 }, { sku: "PAP-A4-080", quantity: 1 }], inventory, context, AT),
      ),
    ).toEqual({
      code: "invalid_request",
      message: "Jedna prośba o zamówienie może zawierać najwyżej 20 produktów, a ta ma już 19. Pozostałe proszę wysłać w nowej prośbie.",
    });
    expect(refused(() => draftAmendment(request, [{ sku: "pap-a3-080", quantity: 1 }], inventory, context, AT))).toMatchObject({
      code: "invalid_request",
    });
    expect(refused(() => draftAmendment(request, [{ sku: "NOPE", quantity: 1 }], inventory, context, AT))).toMatchObject({
      code: "unknown_product",
    });
  });

  test("the store amends only an open request and records when", () => {
    const { inventory, context, store, request } = sent();
    const amendment = draftAmendment(request, [{ sku: "WRI-BP-BLU", quantity: 1 }], inventory, context, AT);

    const result = store.amend("or-aaaaaa", () => amendment, AT);
    expect(result).toEqual({ ok: true, request: { ...request, ...amendment, amendedAt: "2026-12-15T12:00:00.000Z", version: 1 } });
    expect(store.amend("OR-404", () => amendment, AT)).toEqual({ ok: false, reason: "not_found" });
    store.decide(request.id, "accepted", AT);
    expect(store.amend(request.id, () => ({ ...amendment, total: 1 }), AT)).toEqual({ ok: false, reason: "already_decided" });
    expect(store.get(request.id)).toMatchObject({ status: "accepted", total: amendment.total });
  });
});

describe("the order request store", () => {
  test("numbers requests, opens them and records one decision", () => {
    const store = createMemoryOrderRequests(countingBytes());
    const { inventory, context } = setup();
    const draft = requestDraft(CUSTOMER, [{ sku: "PAP-A3-080", quantity: 2 }], inventory, context);

    const first = store.add(draft, new Date("2026-12-15T10:00:00Z"));
    const second = store.add(draft, new Date("2026-12-15T10:05:00Z"));
    expect([first.id, second.id]).toEqual(["OR-AAAAAA", "OR-AAAAAB"]);
    expect(first).toMatchObject({ status: "open", createdAt: "2026-12-15T10:00:00.000Z" });

    const decided = store.decide("or-aaaaaa", "accepted", new Date("2026-12-15T11:00:00Z"));
    expect(decided).toEqual({ ok: true, request: { ...first, status: "accepted", decidedAt: "2026-12-15T11:00:00.000Z", version: 1 } });
    expect(store.decide("OR-AAAAAA", "rejected", new Date())).toEqual({ ok: false, reason: "already_decided" });
    expect(store.decide("OR-999", "rejected", new Date())).toEqual({ ok: false, reason: "not_found" });
    expect(store.list().map((request) => request.status)).toEqual(["accepted", "open"]);
  });

  test("an identical open request from the same customer is found, in any line order", () => {
    const store = createMemoryOrderRequests(countingBytes());
    const { inventory, context } = setup();
    const lines = [
      { sku: "PAP-A3-080", quantity: 2 },
      { sku: "WRI-BP-BLU", quantity: 1 },
    ];
    const draft = requestDraft(CUSTOMER, lines, inventory, context);
    const reordered = requestDraft(CUSTOMER, [...lines].reverse(), inventory, context);
    const other = requestDraft({ ...CUSTOMER, id: "CUS-0002" }, lines, inventory, context);
    const more = requestDraft(CUSTOMER, [{ sku: "PAP-A3-080", quantity: 3 }, lines[1]!], inventory, context);

    const stored = store.add(draft, new Date());
    expect(findOpenDuplicate(store.list(), reordered)?.id).toBe(stored.id);
    expect(findOpenDuplicate(store.list(), other)).toBeUndefined();
    expect(findOpenDuplicate(store.list(), more)).toBeUndefined();
    store.decide(stored.id, "rejected", new Date());
    expect(findOpenDuplicate(store.list(), reordered)).toBeUndefined();
    expect(sameLines(draft.lines, reordered.lines)).toBe(true);
  });

  test("hands out copies", () => {
    const store = createMemoryOrderRequests(countingBytes());
    const { inventory, context } = setup();
    const added = store.add(requestDraft(CUSTOMER, [{ sku: "PAP-A3-080", quantity: 2 }], inventory, context), new Date());
    added.status = "accepted";
    const listed = store.list()[0];
    if (listed) listed.lines[0]!.quantity = 99;
    expect(store.list()[0]).toMatchObject({ status: "open", lines: [{ quantity: 2 }] });
  });
});

describe("staff routes", () => {
  function routes() {
    const { inventory, context } = setup();
    const orderRequests = createMemoryOrderRequests(countingBytes());
    orderRequests.add(requestDraft(CUSTOMER, [{ sku: "PAP-A3-080", quantity: 2 }], inventory, context), new Date());
    orderRequests.add(
      { ...requestDraft(CUSTOMER, [{ sku: "WRI-BP-BLU", quantity: 1 }], inventory, context), relatedOrderId: "ORD-10123" },
      new Date(),
    );
    const now = () => new Date("2026-12-15T12:00:00Z");
    const app = openApp(new Map<symbol, unknown>([[BACKOFFICE, { ...createDeps(), inventory: inventoryInMemory(inventory), orderRequests: stored(orderRequests) }], [CLOCK, now]]), [], "en");
    const call = async (method: string, path: string, body?: unknown) => {
      const { status, body: json } = await (await app).send<any>(method, path, body);
      return { status, json };
    };
    return { call, inventory, orderRequests };
  }

  test("lists order requests and decides one once", async () => {
    const { call } = routes();
    const listed = (await call("GET", "order-requests")).json;
    expect(listed).toMatchObject([
      { id: "OR-AAAAAA", status: "open" },
      { id: "OR-AAAAAB", status: "open", relatedOrderId: "ORD-10123" },
    ]);
    expect(listed[0]).not.toHaveProperty("relatedOrderId");

    expect(await call("POST", "order-requests/OR-AAAAAA/decide", { decision: "accepted", version: 0 })).toEqual({
      status: 200,
      json: expect.objectContaining({ id: "OR-AAAAAA", status: "accepted", decidedAt: "2026-12-15T12:00:00.000Z" }),
    });
    expect(await call("POST", "order-requests/OR-AAAAAA/decide", { decision: "rejected", version: 0 })).toEqual({
      status: 409,
      json: { error: "Order request OR-AAAAAA has already been decided" },
    });
    expect(await call("POST", "order-requests/OR-404/decide", { decision: "rejected", version: 0 })).toEqual({
      status: 404,
      json: { error: "Not found: order request OR-404" },
    });
    expect((await call("POST", "order-requests/OR-AAAAAA/decide", { decision: "maybe", version: 0 })).status).toBe(400);
    expect((await call("POST", "order-requests/OR-AAAAAA/decide", "not json")).status).toBe(400);
  });

  test("a request that changed after staff loaded it is not decided", async () => {
    const { call, orderRequests } = routes();
    const amended = orderRequests.amend("OR-AAAAAA", () => ({ total: 999 }), new Date());
    if (!amended.ok) throw new Error("the request is open");
    const decide = (version?: number) => call("POST", "order-requests/OR-AAAAAA/decide", { decision: "accepted", version });
    expect(await decide(0)).toEqual({
      status: 409,
      json: { error: "The customer changed order request OR-AAAAAA after it was loaded. Check it again and decide again." },
    });
    expect((await decide()).status).toBe(400);
    expect(orderRequests.get("OR-AAAAAA")?.status).toBe("open");
    expect(await decide(amended.request.version)).toMatchObject({ status: 200, json: { status: "accepted", total: 999 } });
  });

  test("staff can open a recount request, and the existing warehouse routes still work", async () => {
    const { call, inventory } = routes();
    expect(await call("POST", "stock-requests", { sku: "PAP-A4-080", reason: "Shelf looks empty" })).toEqual({
      status: 200,
      json: expect.objectContaining({ id: "SR-001", sku: "PAP-A4-080", status: "open", reason: "Shelf looks empty" }),
    });
    expect((await call("POST", "stock-requests", { sku: "NOPE-1", reason: "?" })).status).toBe(404);
    expect((await call("POST", "stock-requests", { sku: "PAP-A4-080" })).status).toBe(400);
    expect((await call("GET", "stock-requests")).json).toHaveLength(1);
    expect((await call("POST", "stock-requests/SR-001/resolve", { countedOnHand: 400 })).status).toBe(200);
    expect(inventory.get("PAP-A4-080")?.onHand).toBe(400);
    expect((await call("GET", "stock")).json).toHaveLength(PRODUCTS.length);
    expect((await call("GET", "calls")).status).toBe(404);
  });
});

describe("cancelling", () => {
  test("an open request is cancelled once; a decided one cannot be, and staff cannot decide a cancelled one", () => {
    const store = createMemoryOrderRequests(countingBytes());
    const { inventory, context } = setup();
    const draft = requestDraft(CUSTOMER, [{ sku: "PAP-A3-080", quantity: 2 }], inventory, context);
    const open = store.add(draft, new Date("2026-12-15T10:00:00Z"));
    const accepted = store.add(draft, new Date("2026-12-15T10:01:00Z"));
    store.decide(accepted.id, "accepted", new Date("2026-12-15T10:02:00Z"));

    const cancelled = store.cancel(open.id, new Date("2026-12-15T10:05:00Z"));
    expect(cancelled).toEqual({ ok: true, request: { ...open, status: "cancelled", decidedAt: "2026-12-15T10:05:00.000Z", version: 1 } });
    expect(store.cancel(open.id, new Date())).toEqual(cancelled);
    expect(store.cancel(accepted.id, new Date())).toEqual({ ok: false, reason: "already_decided" });
    expect(store.cancel("OR-404", new Date())).toEqual({ ok: false, reason: "not_found" });
    expect(store.decide(open.id, "accepted", new Date())).toEqual({ ok: false, reason: "already_decided" });
    expect(store.get("or-aaaaaa")?.status).toBe("cancelled");
    expect(store.get("OR-404")).toBeUndefined();
  });
});

describe("request ids", () => {
  test("are OR- and six random base32 characters, not a sequence anyone could guess", () => {
    const store = createMemoryOrderRequests();
    const { inventory, context } = setup();
    const draft = requestDraft(CUSTOMER, [{ sku: "PAP-A3-080", quantity: 1 }], inventory, context);
    const ids = Array.from({ length: 50 }, () => store.add(draft, new Date()).id);
    for (const id of ids) expect(id).toMatch(/^OR-[A-Z2-7]{6}$/);
    expect(new Set(ids).size).toBe(50);
    expect(ids).not.toContain("OR-AAAAAA");
  });

  test("a random id that is already taken is drawn again", () => {
    let calls = 0;
    const repeating = (count: number) => new Uint8Array(count).fill(calls++ < 2 ? 0 : 1);
    const store = createMemoryOrderRequests(repeating);
    const { inventory, context } = setup();
    const draft = requestDraft(CUSTOMER, [{ sku: "PAP-A3-080", quantity: 1 }], inventory, context);
    expect([store.add(draft, new Date()).id, store.add(draft, new Date()).id]).toEqual(["OR-AAAAAA", "OR-BBBBBB"]);
  });
});
