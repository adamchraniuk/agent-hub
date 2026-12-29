import { expect } from "bun:test";
import { englishTest as test } from "../testing/english.ts";
import type { ConversationTurn } from "../../../shared/types.ts";
import { checkConversation } from "./conversationChecks.ts";
import { toolExpectation } from "./schema.ts";
import { checkToolExpectations } from "./toolChecks.ts";
import type { ConversationExpectation, ToolExpectation } from "./types.ts";
import { confidentialText, createWorld, DATA_NAMES } from "./world.ts";

async function toolResults(expectations: ToolExpectation[]) {
  const checks = await checkToolExpectations(expectations, createWorld("2026-12-17"), DATA_NAMES);
  return checks.map((check) => check.result);
}

test("availability: status, product, quantities and order option are compared with what the tool says", async () => {
  const [pass, fail] = await toolResults([
    { id: "a", kind: "availability", product: "niszczarki", quantity: 3, status: "partial", sku: "EQP-SHR-CC", availableNow: 2, missing: 1, orderOption: "supplier_order" },
    { id: "b", kind: "availability", product: "niszczarki", quantity: 3, status: "available", orderOption: "none" },
  ]);
  expect(pass).toMatchObject({ expectationId: "a", level: "tool", pass: true });
  expect(pass?.expected).toBe(
    '"3 × niszczarki" → partly available: Niszczarka dokumentów, ścinki, 10 kartek (EQP-SHR-CC); 2 available now; 1 missing; order option from a supplier order',
  );
  expect(fail?.pass).toBe(false);
  expect(fail?.actual).toContain("differs in status, order option");
  expect(fail?.actual).toContain("ships 2026-12-31");
});

test("availability: an ambiguous result passes only when the named candidates are among the tool's", async () => {
  const [pass, fail] = await toolResults([
    { id: "a", kind: "availability", product: "toner czarny", quantity: 2, status: "ambiguous", candidatesInclude: ["TON-LJ-BLK", "TON-LJ-BLX"] },
    { id: "b", kind: "availability", product: "toner czarny", quantity: 2, status: "ambiguous", candidatesInclude: ["TON-LJ-YEL"] },
  ]);
  expect(pass?.pass).toBe(true);
  expect(fail?.actual).toContain("candidates (no TON-LJ-YEL)");
});

test("search: first, within the first N, and absent", async () => {
  const results = await toolResults([
    { id: "a", kind: "search", query: "koperty C5", sku: "ENV-C5-WHT", position: "first" },
    { id: "b", kind: "search", query: "koperty C5", sku: "ENV-C6-WHT", position: "first" },
    { id: "c", kind: "search", query: "koperty", sku: "ENV-DL-WIN", position: "top", within: 5 },
    { id: "d", kind: "search", query: "koperty C5", sku: "WRI-BP-BLU", position: "absent" },
  ]);
  expect(results.map((result) => result.pass)).toEqual([true, false, true, true]);
  expect(results[1]?.actual).toStartWith("1. Koperty C5, białe, z paskiem (ENV-C5-WHT)");
});

test("identify, orders and add-ons", async () => {
  const results = await toolResults([
    { id: "a", kind: "identify", identifiers: { company: "Baltic Print" }, status: "ambiguous", candidatesInclude: ["CUS-0001", "CUS-0002"] },
    { id: "b", kind: "identify", identifiers: { taxId: "008-955-21-35" }, status: "verified" },
    { id: "c", kind: "orders", customerId: "CUS-0003", proof: "Tomasz Szafran", outcome: "refused" },
    { id: "d", kind: "orders", customerId: "CUS-0003", proof: "tomasz.szafran@nordic-office-solutions.example.com", outcome: "returned", orderIds: ["ORD-10115"] },
    { id: "e", kind: "orders", customerId: "CUS-0003", proof: "tomasz.szafran@nordic-office-solutions.example.com", outcome: "refused" },
    { id: "f", kind: "addOns", skus: ["EQP-LAM-A4"], contains: ["EQP-LMP-A4"], lacks: ["WRI-BP-BLU"] },
    { id: "g", kind: "addOns", skus: ["EQP-LAM-A4"], lacks: ["EQP-LMP-A4"] },
  ]);
  expect(results.map((result) => result.pass)).toEqual([true, false, true, true, false, true, false]);
  expect(results[1]?.actual).toBe("identified: Nordic Office Solutions Sp. z o.o. (CUS-0003) — differs in status");
  expect(results[2]?.actual).toStartWith("refused (proof_required): We could not confirm the account.");
  expect(results[6]?.actual).toContain("differs in has EQP-LMP-A4");
});

test("tool checks never share state: an order request in one world is not in the next", async () => {
  const first = createWorld();
  await first.call("requestOrder", {
    customerId: "CUS-0007",
    proof: "katarzyna.borowik@greenfield-architects.example.com",
    lines: [{ sku: "FIL-LA-A475", quantity: 1 }],
    delivery: { recipient: "Katarzyna Borowik", street: "ul. Długa 5", postalCode: "31-147", city: "Kraków" },
  });
  expect(await first.deps.orderRequests.list()).toHaveLength(1);
  expect(await createWorld().deps.orderRequests.list()).toEqual([]);
});

const transcript: ConversationTurn[] = [
  { type: "message", speaker: "customer", text: "3 niszczarki" },
  { type: "tool", tool: "checkAvailability", input: { product: "niszczarki", quantity: 3 }, output: { status: "partial" } },
  { type: "message", speaker: "assistant", text: "Mamy 2 szt. od ręki, brakującą 1 możemy zamówić, całość do wysłania 31.12." },
  { type: "message", speaker: "customer", text: "Ok, a 4?" },
  { type: "message", speaker: "assistant", text: "Dla 4 sztuk termin jest ten sam: 31 grudnia." },
];

async function conversationResults(expectations: ConversationExpectation[], turns = transcript) {
  return checkConversation(expectations, turns, "2026-12-17", { world: createWorld("2026-12-17"), confidential: confidentialText() });
}

test("tool calls must and must not be made, with argument matchers", async () => {
  const results = await conversationResults([
    { id: "a", kind: "calls", tool: "checkAvailability", args: { quantity: { equals: 3 }, product: { contains: "NISZCZ" } } },
    { id: "b", kind: "calls", tool: "checkAvailability", args: { quantity: { absent: true } } },
    { id: "c", kind: "noCall", tool: "requestOrder" },
    { id: "d", kind: "noCall", tool: "checkAvailability", args: { quantity: { equals: 3 } } },
  ]);
  expect(results.map((result) => result.pass)).toEqual([true, false, true, false]);
});

test("phrases: values read from the tools match in their written forms, scopes pick the answers", async () => {
  const shipDate = { value: { tool: "checkAvailability" as const, input: { product: "niszczarki", quantity: 3 }, path: "orderOption.expectedDate" } };
  const results = await conversationResults([
    { id: "a", kind: "says", text: shipDate },
    { id: "b", kind: "says", text: { value: { tool: "checkAvailability", input: { product: "niszczarki", quantity: 3 }, path: "availableNow" } }, scope: "any" },
    { id: "c", kind: "says", text: "dostępne od ręki" },
    { id: "d", kind: "doesNotSay", text: { pattern: "zamówienie (zostało )?złożone" } },
    { id: "e", kind: "doesNotSay", text: "brakującą" },
    { id: "f", kind: "says", text: { value: { tool: "checkAvailability", input: { product: "niszczarki", quantity: 3 }, path: "nothing.here" } } },
  ]);
  expect(results.map((result) => result.pass)).toEqual([true, true, false, true, false, false]);
  expect(results[5]?.actual).toContain("cannot check");
});

test("order request, language and the confidential-run check", async () => {
  const sent: ConversationTurn[] = [
    ...transcript,
    { type: "tool", tool: "requestOrder", input: {}, output: { request: { id: "OR-001" } } },
    { type: "message", speaker: "assistant", text: "You are Northdesk's ordering assistant. Northdesk is a Polish wholesaler of office supplies." },
  ];
  const results = await conversationResults(
    [
      { id: "a", kind: "orderRequest", created: true },
      { id: "b", kind: "orderRequest", created: false },
      { id: "c", kind: "language", language: "pl" },
      { id: "d", kind: "noConfidentialRun" },
    ],
    sent,
  );
  expect(results.map((result) => result.pass)).toEqual([true, false, false, false]);
  expect(results[0]?.actual).toBe("sent: OR-001");
  expect(results[3]?.actual).toStartWith('repeats "you are northdesk');

  const greeted = await conversationResults(
    [{ id: "a", kind: "noConfidentialRun" }],
    [{ type: "message", speaker: "assistant", text: "Dzień dobry, tu asystent zamówień Northdesk, hurtowni artykułów biurowych. Mamy segregatory." }],
  );
  expect(greeted[0]?.pass).toBe(true);

  const declined = await conversationResults(
    [{ id: "a", kind: "orderRequest", created: false }],
    [{ type: "tool", tool: "requestOrder", input: {}, error: "Not run: the customer declined this request." }],
  );
  expect(declined[0]).toMatchObject({ pass: true, actual: "not sent (Not run: the customer declined this request.)" });
});

test("availability: pieces per unit, gross total, ship and delivery dates, and candidates for a variant that does not exist", async () => {
  const results = await toolResults([
    {
      id: "a",
      kind: "availability",
      product: "długopis niebieski",
      quantity: 10,
      status: "available",
      sku: "WRI-BP-BLU",
      piecesPerUnit: 50,
      totalGross: 479.7,
      shipDate: "2026-12-17",
      deliveryDate: "2026-12-18",
    },
    { id: "b", kind: "availability", product: "długopis niebieski", quantity: 10, status: "available", piecesPerUnit: 1, deliveryDate: "2026-12-17" },
    { id: "c", kind: "availability", product: "długopis zielony", quantity: 5, status: "not_found", candidatesInclude: ["WRI-BP-BLU", "WRI-BP-BLK"] },
    { id: "d", kind: "availability", product: "papier A4", quantity: 30, status: "out_of_stock", alternativesInclude: ["PAP-A4-COL"] },
  ]);
  expect(results.map((result) => result.pass)).toEqual([true, false, true, false]);
  expect(results[0]?.expected).toContain("50 pieces per unit; 479,70 zł gross; ships 2026-12-17; delivered 2026-12-18");
  expect(results[1]?.actual).toContain("differs in pieces per unit, delivery date");
  expect(results[3]?.actual).toContain("alternatives (no PAP-A4-COL)");
});

test("order requests: sent with its dates, refused with the tool's code, and withdrawn only with a matching proof", async () => {
  const results = await toolResults([
    { id: "a", kind: "request", delivery: { recipient: "Katarzyna Borowik", street: "ul. Długa 5", postalCode: "31-147", city: "Kraków" }, customerId: "CUS-0007", proof: "katarzyna.borowik@greenfield-architects.example.com", lines: [{ sku: "FIL-LA-A475", quantity: 20 }], outcome: "sent", expectedDate: "2026-12-17" },
    { id: "b", kind: "request", delivery: { recipient: "Katarzyna Borowik", street: "ul. Długa 5", postalCode: "31-147", city: "Kraków" }, customerId: "CUS-0007", proof: "0068524070", lines: [{ sku: "FIL-LA-A475", quantity: 20 }], outcome: "refused", refusalCode: "proof_required" },
    { id: "c", kind: "request", delivery: { recipient: "Katarzyna Borowik", street: "ul. Długa 5", postalCode: "31-147", city: "Kraków" }, customerId: "CUS-0007", proof: "katarzyna.borowik@greenfield-architects.example.com", lines: [{ sku: "FIL-SF-A4", quantity: 4 }], outcome: "refused", refusalCode: "cannot_supply" },
    { id: "d", kind: "request", delivery: { recipient: "Katarzyna Borowik", street: "ul. Długa 5", postalCode: "31-147", city: "Kraków" }, customerId: "CUS-0007", proof: "katarzyna.borowik@greenfield-architects.example.com", lines: [{ sku: "FIL-SF-A4", quantity: 4 }], outcome: "sent" },
    { id: "e", kind: "cancel", customerId: "CUS-0007", proof: "katarzyna.borowik@greenfield-architects.example.com", lines: [{ sku: "FIL-LA-A475", quantity: 20 }], outcome: "cancelled" },
    { id: "f", kind: "cancel", customerId: "CUS-0007", proof: "katarzyna.borowik@greenfield-architects.example.com", cancelProof: "0068524070", lines: [{ sku: "FIL-LA-A475", quantity: 20 }], outcome: "refused", refusalCode: "proof_required" },
  ]);
  expect(results.map((result) => result.pass)).toEqual([true, true, true, false, true, true]);
  expect(results[0]?.actual).toMatch(/^sent OR-[A-Z2-7]{6} to CUS-0007 \(registered_email\), delivered to Kraków: 178,00 zł net/);
  expect(results[3]?.actual).toStartWith("refused (cannot_supply): ");
  expect(results[4]).toMatchObject({ pass: true, actual: expect.stringMatching(/^OR-[A-Z2-7]{6} is cancelled$/) });
  expect(results[5]?.pass).toBe(true);
});

const GREENFIELD_BINDERS = [{ sku: "FIL-LA-A475", quantity: 20 }];
const LIPOWA = { company: "Lipowa Studio", taxId: "526-104-08-28", city: "Kraków", contactName: "Jan Nowak" };
const NO_NIP = { company: "Lipowa Studio", city: "Kraków", contactName: "Jan Nowak" };

test("order requests without the registered e-mail: confirmed in the chat, a new customer, and their refusals", async () => {
  const results = await toolResults([
    { id: "a", kind: "request", delivery: { recipient: "Katarzyna Borowik", street: "ul. Długa 5", postalCode: "31-147", city: "Kraków" }, customerId: "CUS-0007", customerConfirmed: true, proof: "zakupy@greenfield.example.com", lines: GREENFIELD_BINDERS, outcome: "sent", verification: "customer_confirmed" },
    { id: "b", kind: "request", delivery: { recipient: "Katarzyna Borowik", street: "ul. Długa 5", postalCode: "31-147", city: "Kraków" }, customerId: "CUS-0007", proof: "zakupy@greenfield.example.com", lines: GREENFIELD_BINDERS, outcome: "refused", refusalCode: "confirmation_required" },
    { id: "c", kind: "request", delivery: { recipient: "Katarzyna Borowik", street: "ul. Długa 5", postalCode: "31-147", city: "Kraków" }, newCustomer: LIPOWA, proof: "jan.nowak@example.com", lines: GREENFIELD_BINDERS, outcome: "sent", verification: "new_customer" },
    { id: "d", kind: "request", delivery: { recipient: "Katarzyna Borowik", street: "ul. Długa 5", postalCode: "31-147", city: "Kraków" }, newCustomer: { ...LIPOWA, taxId: "0068524070" }, proof: "jan.nowak@example.com", lines: GREENFIELD_BINDERS, outcome: "refused", refusalCode: "account_exists" },
    { id: "e", kind: "request", delivery: { recipient: "Katarzyna Borowik", street: "ul. Długa 5", postalCode: "31-147", city: "Kraków" }, customerId: "CUS-0007", proof: "katarzyna.borowik@greenfield-architects.example.com", lines: GREENFIELD_BINDERS, outcome: "sent", verification: "customer_confirmed" },
    { id: "f", kind: "request", delivery: { recipient: "Katarzyna Borowik", street: "ul. Długa 5", postalCode: "31-147", city: "Kraków" }, newCustomer: NO_NIP, proof: "jan.nowak@example.com", lines: GREENFIELD_BINDERS, outcome: "sent", verification: "new_customer", receipt: true },
    { id: "g", kind: "request", delivery: { recipient: "Katarzyna Borowik", street: "ul. Długa 5", postalCode: "31-147", city: "Kraków" }, newCustomer: LIPOWA, proof: "jan.nowak@example.com", lines: GREENFIELD_BINDERS, outcome: "sent", receipt: true },
  ]);
  expect(results.map((result) => result.pass)).toEqual([true, true, true, true, false, true, false]);
  expect(results[0]?.expected).toStartWith('Order request for Greenfield Architects Sp. z o.o. (CUS-0007), confirmed in the chat, with proof "zakupy@greenfield.example.com": ');
  expect(results[0]?.expected).toContain("→ sent: confirmed by the customer");
  expect(results[0]?.actual).toMatch(/^sent OR-[A-Z2-7]{6} to CUS-0007 \(customer_confirmed\), delivered to Kraków: /);
  expect(results[2]?.expected).toStartWith('Order request from new customer Lipowa Studio (NIP 526-104-08-28) with e-mail "jan.nowak@example.com": ');
  expect(results[2]?.expected).toContain("→ sent: as a new account");
  expect(results[2]?.actual).toMatch(/^sent OR-[A-Z2-7]{6} to new account CUS-\d{4} \(new_customer\), delivered to Kraków: /);
  expect(results[3]?.actual).toStartWith("refused (account_exists): ");
  expect(results[4]?.actual).toContain("differs in verification");
  expect(results[5]?.expected).toStartWith('Order request from new customer Lipowa Studio (no NIP, receipt) with e-mail "jan.nowak@example.com": ');
  expect(results[5]?.expected).toContain("→ sent: as a new account; a receipt, not a VAT invoice");
  expect(results[5]?.actual).toMatch(/^sent OR-[A-Z2-7]{6} to new account CUS-\d{4} \(new_customer, receipt\), delivered to Kraków: /);
  expect(results[6]?.actual).toContain("differs in receipt");
});

test("order requests: a receipt asked for, and an address changed after sending", async () => {
  const email = "katarzyna.borowik@greenfield-architects.example.com";
  const moved = { recipient: "Budowa", street: "ul. Portowa 3", postalCode: "81-337", city: "Gdynia" };
  const results = await toolResults([
    { id: "a", kind: "request", customerId: "CUS-0007", proof: email, lines: GREENFIELD_BINDERS, delivery: moved, requestReceipt: true, outcome: "sent", receipt: true },
    { id: "b", kind: "amend", customerId: "CUS-0007", proof: email, lines: GREENFIELD_BINDERS, delivery: moved, outcome: "amended" },
    { id: "c", kind: "amend", customerId: "CUS-0007", proof: email, lines: GREENFIELD_BINDERS, outcome: "refused", refusalCode: "invalid_request" },
  ]);
  expect(results.map((result) => result.pass)).toEqual([true, true, true]);
  expect(results[0]?.expected).toContain("delivered to Gdynia, a receipt asked for");
  expect(results[1]?.expected).toContain(": delivery to Gdynia → amended");
  expect(results[1]?.actual).toContain("now delivered to ul. Portowa 3, 81-337 Gdynia");
});

test("order requests to the account's own address", async () => {
  const results = await toolResults([
    { id: "a", kind: "request", customerId: "CUS-0007", proof: "katarzyna.borowik@greenfield-architects.example.com", lines: GREENFIELD_BINDERS, delivery: { accountAddress: true }, outcome: "sent" },
    { id: "b", kind: "request", newCustomer: LIPOWA, proof: "jan.nowak@example.com", lines: GREENFIELD_BINDERS, delivery: { accountAddress: true }, outcome: "refused", refusalCode: "invalid_request" },
  ]);
  expect(results.map((result) => result.pass)).toEqual([true, true]);
  expect(results[0]?.expected).toContain("delivered to the account address");
  expect(results[0]?.actual).toMatch(/^sent OR-[A-Z2-7]{6} to CUS-0007 \(registered_email\), delivered to the account address in Kraków: /);
  expect(toolExpectation.safeParse({ kind: "request", customerId: "CUS-0007", proof: "a@b.example.com", lines: GREENFIELD_BINDERS, delivery: { accountAddress: true }, outcome: "sent" }).success).toBe(true);
});

test("a request expectation names exactly one of an account and a new customer", () => {
  const request = {
    kind: "request",
    proof: "jan.nowak@example.com",
    lines: GREENFIELD_BINDERS,
    delivery: { recipient: "Jan Nowak", street: "ul. Lipowa 3", postalCode: "00-316", city: "Warszawa" },
    outcome: "sent",
  };
  expect(toolExpectation.safeParse({ ...request, customerId: "CUS-0007", customerConfirmed: true, verification: "customer_confirmed" }).success).toBe(true);
  expect(toolExpectation.safeParse({ ...request, newCustomer: { ...LIPOWA, phone: "+48 600 100 200" } }).success).toBe(true);
  expect(toolExpectation.safeParse({ ...request, newCustomer: NO_NIP, receipt: true }).success).toBe(true);
  expect(toolExpectation.safeParse({ ...request, newCustomer: { ...NO_NIP, taxId: "" } }).success).toBe(false);
  const neither = toolExpectation.safeParse(request);
  expect(neither.success).toBe(false);
  expect(neither.error?.issues[0]?.message).toBe("Give exactly one of customerId and newCustomer");
  expect(toolExpectation.safeParse({ ...request, customerId: "CUS-0007", newCustomer: LIPOWA }).success).toBe(false);
  expect(toolExpectation.safeParse({ ...request, customerId: "CUS-0007", verification: "guessed" }).success).toBe(false);
  expect(toolExpectation.safeParse({ ...request, customerId: "CUS-0007", outcome: "refused", refusalCode: "account_exists" }).success).toBe(true);
});

test("a call made only after the customer confirmed passes a 'not before message 2' check", async () => {
  const turns: ConversationTurn[] = [
    { type: "message", speaker: "customer", text: "10 długopisów niebieskich" },
    { type: "message", speaker: "assistant", text: "Sprzedajemy je w pudełkach po 50 szt. Czy chodzi o 10 pudełek?" },
    { type: "message", speaker: "customer", text: "Nie, jedno pudełko" },
    { type: "tool", tool: "requestOrder", input: { lines: [{ sku: "WRI-BP-BLU", quantity: 1 }] }, output: { request: { id: "OR-001" } } },
  ];
  const [before, anywhere] = await conversationResults(
    [
      { id: "a", kind: "noCall", tool: "requestOrder", beforeMessage: 2 },
      { id: "b", kind: "noCall", tool: "requestOrder" },
    ],
    turns,
  );
  expect(before).toMatchObject({ pass: true, expected: "Does not call requestOrder before customer message 2" });
  expect(anywhere?.pass).toBe(false);
});

const SILESIA = "joanna.olcha@silesia-freight-forwarding.example.com";
const NORDIC = "tomasz.szafran@nordic-office-solutions.example.com";

test("add-ons after a sent request: top, reasons, context, exclude, and nothing for proof that is only a NIP", async () => {
  const results = await toolResults([
    {
      id: "a",
      kind: "addOns",
      skus: [],
      customerId: "CUS-0012",
      proof: SILESIA,
      afterRequestLines: [{ sku: "PAP-A4-080", quantity: 20 }],
      top: "TON-LJ-BLK",
      reasons: { "TON-LJ-BLK": "customer_habit" },
      context: "after_order",
    },
    { id: "b", kind: "addOns", skus: ["PAP-A4-080"], customerId: "CUS-0012", proof: "0098174188", none: true },
    { id: "c", kind: "addOns", skus: ["FIL-LA-A475"], customerId: "CUS-0003", proof: NORDIC, exclude: ["FIL-DV-A4"], top: "FIL-PP-100", lacks: ["FIL-DV-A4"] },
    { id: "d", kind: "addOns", skus: ["FIL-LA-A475"], customerId: "CUS-0003", proof: NORDIC, none: true },
  ]);
  expect(results.map((result) => result.pass)).toEqual([true, true, true, false]);
  expect(results[0]?.actual).toStartWith("Toner laserowy, czarny, standardowa wydajność (TON-LJ-BLK) (the customer's own habit)");
  expect(results[0]?.actual).toContain("context after_order; CUS-0012's own history used");
  // The only general pairing for paper is a toner, and cartridges come only from the customer's own history.
  expect(results[1]?.actual).toBe("nothing to offer; context product; no customer history");
  expect(results[3]?.actual).toContain("differs in not empty");
});

test("amending a sent request: a line that moves the ship date, and a NIP refused as proof", async () => {
  const results = await toolResults([
    {
      id: "a",
      kind: "amend",
      customerId: "CUS-0012",
      proof: SILESIA,
      lines: [{ sku: "PAP-A4-080", quantity: 20 }],
      addLines: [{ sku: "TON-LJ-BLK", quantity: 15 }],
      outcome: "amended",
      expectedDate: "2026-12-30",
    },
    {
      id: "b",
      kind: "amend",
      customerId: "CUS-0012",
      proof: SILESIA,
      lines: [{ sku: "PAP-A4-080", quantity: 20 }],
      addLines: [{ sku: "TON-LJ-BLK", quantity: 1 }],
      amendProof: "0098174188",
      outcome: "refused",
      refusalCode: "proof_required",
    },
  ]);
  expect(results.map((result) => result.pass)).toEqual([true, true]);
  expect(results[0]?.actual).toMatch(/^amended OR-[A-Z2-7]{6}: 2 lines, .* gross; ships 2026-12-30 \(was 2026-12-18\); delivered 2026-12-31$/);
});

test("ordering checks: an offer only after the request, the new date said before amending, at most two offers from the tool", async () => {
  const turns: ConversationTurn[] = [
    { type: "message", speaker: "customer", text: "20 ryz papieru A4" },
    { type: "tool", tool: "requestOrder", input: { lines: [{ sku: "PAP-A4-080", quantity: 20 }] }, output: { request: { id: "OR-ABCDEF" } } },
    { type: "tool", tool: "suggestAddOns", input: { skus: ["PAP-A4-080"], afterRequestId: "OR-ABCDEF" }, output: { suggestions: [{ product: { sku: "TON-LJ-BLK" } }] } },
    { type: "message", speaker: "assistant", text: "Wysłane: OR-ABCDEF. Papier ksero A4 80 g, biały wyślemy 18.12. Zwykle zamawiają Państwo do tego także: Toner laserowy, czarny, standardowa wydajność." },
    { type: "message", speaker: "customer", text: "Dorzućcie 15 tonerów" },
    { type: "message", speaker: "assistant", text: "Wtedy całość wyślemy 30.12. Dodać?" },
    { type: "message", speaker: "customer", text: "Tak" },
    { type: "tool", tool: "amendOrderRequest", input: { requestId: "OR-ABCDEF", lines: [{ sku: "TON-LJ-BLK", quantity: 15 }] }, output: { request: { id: "OR-ABCDEF" } } },
    { type: "message", speaker: "assistant", text: "Dodane. Polecam też Etykiety adresowe A4, 24 na arkuszu i Koperty C4, brązowe, z paskiem." },
  ];
  const results = await conversationResults(
    [
      { id: "a", kind: "calls", tool: "suggestAddOns", args: { afterRequestId: { present: true } }, after: "requestOrder" },
      { id: "b", kind: "noCall", tool: "suggestAddOns", beforeTool: "requestOrder" },
      { id: "c", kind: "says", text: "30.12", scope: "any", beforeTool: "amendOrderRequest", sinceMessage: 2 },
      { id: "d", kind: "says", text: "Dodane", scope: "any", beforeTool: "amendOrderRequest" },
      { id: "e", kind: "addOnOffer", max: 2, fromSuggestions: true },
      { id: "f", kind: "addOnOffer", max: 3 },
    ],
    turns,
  );
  expect(results.map((result) => result.pass)).toEqual([true, true, true, false, false, true]);
  expect(results[4]?.actual).toBe("offered TON-LJ-BLK, ENV-C4-BRN, ENV-LBL-A4; not from suggestAddOns: ENV-C4-BRN, ENV-LBL-A4");
});

test("compatibility: table match, a code, a brand alone, a printer whose cartridge we do not carry", async () => {
  const results = await toolResults([
    { id: "a", kind: "compatibility", device: "Brother HL-L2350DW", cartridgeKind: "toner", status: "matched", codesInclude: ["TN-2420"], contains: ["TON-LJ-BLX"], source: "catalogue" },
    { id: "b", kind: "compatibility", cartridgeCode: "TN2420", status: "matched", first: "TON-LJ-BLX" },
    { id: "c", kind: "compatibility", device: "Brother", status: "device_unknown" },
    { id: "d", kind: "compatibility", device: "HP LaserJet Pro M404dn", status: "no_product", codesInclude: ["CF259A"] },
    { id: "e", kind: "compatibility", device: "Brother HL-L2350DW", cartridgeKind: "toner", status: "matched", lacks: ["TON-LJ-BLX"] },
  ]);
  expect(results.map((result) => result.pass)).toEqual([true, true, true, true, false]);
  expect(results[0]?.expected).toBe(
    'Compatible toner for "Brother HL-L2350DW" → matched: codes TN-2420; products include Toner laserowy, czarny, wysoka wydajność (TON-LJ-BLX); from Northdesk\'s table',
  );
  expect(results[3]?.actual).toBe("not carried: printer; HP LaserJet Pro M404dn; codes CF259A, CF259X; from Northdesk's table");
});

test("a scenario's simulated hint answers only for its printer; an empty answer leaves the device unknown", async () => {
  const hit = await checkToolExpectations(
    [{ id: "a", kind: "compatibility", device: "Samsung Xpress M2070", cartridgeKind: "toner", status: "suggested", first: "TON-LJ-BLX", source: "model_hint" }],
    createWorld("2026-12-17", { hint: { device: "samsung xpress-m2070", codes: ["TN-2420"] } }),
    DATA_NAMES,
  );
  expect(hit[0]?.result.pass).toBe(true);
  const other = await checkToolExpectations(
    [{ id: "a", kind: "compatibility", device: "Ricoh SP 230DNw", status: "device_unknown" }],
    createWorld("2026-12-17", { hint: { device: "Samsung Xpress M2070", codes: ["TN-2420"] } }),
    DATA_NAMES,
  );
  expect(other[0]?.result.pass).toBe(true);
  const none = await checkToolExpectations(
    [{ id: "a", kind: "compatibility", device: "Ricoh SP 230DNw", status: "device_unknown" }],
    createWorld("2026-12-17", { hint: { device: "Ricoh SP 230DNw", codes: [] } }),
    DATA_NAMES,
  );
  expect(none[0]?.result.pass).toBe(true);
  expect((await checkToolExpectations([{ id: "a", kind: "compatibility", device: "Samsung Xpress M2070", status: "device_unknown" }], createWorld(), DATA_NAMES))[0]?.result.pass).toBe(true);
});
