import { expect, test } from "bun:test";
import type { AgentTools, OrderRequest, Page, SalesInvoice } from "../../../shared/types.ts";
import { createDeps, CUSTOMERS, PRODUCTS, STOCK } from "../agent/fixtures.ts";
import { type AgentDeps, createTools } from "../agent/tools.ts";
import { CLOCK } from "../core/tokens.ts";
import { openApp } from "../testing/app.ts";
import { sharedDatabase } from "../testing/programs.ts";
import { openBackofficeStore } from "./databaseStore.ts";
import { BACKOFFICE } from "./tokens.ts";

type Asked = AgentTools["requestOrder"]["input"];
const delivery = { recipient: "Jan Nowak", street: "ul. Lipowa 12/3", postalCode: "15-001", city: "Białystok" };
const paper = [{ sku: "PAP-A3-080", quantity: 2 }];
const known = { customerId: "CUS-0001", proof: "office@cus-0001.example.com", delivery };

async function northdesk(store: "database" | "memory" = "database") {
  let now = new Date("2026-12-15T09:30:00Z");
  const saved = store === "database" && (await openBackofficeStore((await sharedDatabase())(), { customers: CUSTOMERS, products: PRODUCTS, stock: STOCK }));
  const deps: AgentDeps = { ...createDeps(), ...saved };
  const { send } = await openApp(new Map<symbol, unknown>([[BACKOFFICE, deps], [CLOCK, () => now]]));
  async function order(input: Asked): Promise<OrderRequest> {
    const execute = createTools(deps, undefined, now).requestOrder.execute as unknown as (input: Asked, options: object) => Promise<AgentTools["requestOrder"]["output"]>;
    const { request } = await execute(input, { toolCallId: crypto.randomUUID(), messages: [], context: {} });
    return (await deps.orderRequests.get(request.id))!;
  }
  return {
    order,
    decide: async (id: string, decision: "accepted" | "rejected", at: string) => {
      now = new Date(at);
      expect((await send("POST", `order-requests/${id}/decide`, { decision, version: 0 })).status).toBe(200);
    },
    invoices: async (after = "") => (await send<Page<SalesInvoice>>("GET", `sales-invoices${after && `?after=${encodeURIComponent(after)}`}`)).body,
  };
}

test("an accepted request gives a sales Invoice, and reading it again gives the same one", async () => {
  const { order, decide, invoices } = await northdesk();
  const { id } = await order({ ...known, lines: [...paper, { sku: "WRI-BP-BLU", quantity: 1 }] });
  expect(await invoices()).toEqual({ items: [] });

  await decide(id, "accepted", "2026-12-15T23:30:00Z");
  const first = await invoices();
  expect(first).toEqual({
    items: [{
      requestId: id,
      number: `ND/2026/12/${id.slice(3)}`,
      issuedOn: "2026-12-16",
      dueOn: "2026-12-30",
      seller: { name: "Northdesk", taxId: "0052601817", address: "ul. Magazynowa 14, 00-010 Warszawa" },
      buyer: { name: "Baltic Print Sp. z o.o.", taxId: "0000010000", address: "ul. Grunwaldzka 82, 80-244 Gdańsk" },
      lines: [
        { name: "Papier ksero A3 80 g, biały", unit: "ryza (500 ark.)", quantity: 2, unitPrice: 38.9, vatRate: 0.23, net: 77.8, vat: 17.89, gross: 95.69 },
        { name: "Długopis, niebieski", unit: "pudełko (50 szt.)", quantity: 1, unitPrice: 39, vatRate: 0.23, net: 39, vat: 8.97, gross: 47.97 },
      ],
      net: 116.8,
      vat: 26.86,
      gross: 143.66,
    }],
  });

  const later = await order({ ...known, lines: paper });
  await decide(later.id, "accepted", "2027-01-04T10:00:00Z");
  expect((await invoices()).items.slice(1)).toEqual(first.items);
});

test("open, rejected and withdrawn requests, receipts and customers without a tax number give no Invoice", async () => {
  const { order, decide, invoices } = await northdesk();
  await order({ ...known, lines: paper });
  const rejected = await order({ ...known, lines: [{ sku: "PAP-A3-080", quantity: 3 }] });
  await decide(rejected.id, "rejected", "2026-12-15T10:00:00Z");
  const receipt = await order({ ...known, receipt: true, lines: [{ sku: "PAP-A3-080", quantity: 4 }] });
  const nameless = await order({ newCustomer: { company: "Lipowa Studio", city: "Kraków", contactName: "Jan Nowak" }, proof: "jan.nowak@example.com", delivery, lines: paper });
  for (const { id } of [receipt, nameless]) await decide(id, "accepted", "2026-12-15T10:00:00Z");
  expect(await invoices()).toEqual({ items: [] });
});

test("the Invoice has the tax number that a new customer typed, and the city when there is no address", async () => {
  const { order, decide, invoices } = await northdesk();
  const { id } = await order({ newCustomer: { company: "Lipowa Studio", taxId: "001-234-56-78", city: "Kraków", contactName: "Jan Nowak" }, proof: "jan.nowak@example.com", delivery, lines: paper });
  await decide(id, "accepted", "2026-12-15T10:00:00Z");
  expect((await invoices()).items.map(({ buyer }) => buyer)).toEqual([{ name: "Lipowa Studio", taxId: "0012345678", address: "Kraków" }]);
});

for (const store of ["database", "memory"] as const) {
  test(`Invoices come in pages from the latest decision, without the receipts between them (${store})`, async () => {
    const { order, decide, invoices } = await northdesk(store);
    const accepted: string[] = [];
    for (let at = 0; at < 53; at++) {
      const { id } = await order({ ...known, secondRequest: true, ...(at % 25 === 1 && { receipt: true }), lines: paper });
      await decide(id, "accepted", new Date(Date.UTC(2026, 11, 16, 8, at)).toISOString());
      if (at % 25 !== 1) accepted.unshift(id);
    }
    const first = await invoices();
    expect(first.items.map(({ requestId }) => requestId)).toEqual(accepted.slice(0, 50));
    expect(first.next).toBeUndefined();

    const { id } = await order({ ...known, secondRequest: true, lines: paper });
    await decide(id, "accepted", "2026-12-17T08:00:00Z");
    const [page, all] = [await invoices(), [id, ...accepted]];
    expect(page.items.map(({ requestId }) => requestId)).toEqual(all.slice(0, 50));
    expect((await invoices(page.next)).items.map(({ requestId }) => requestId)).toEqual(all.slice(50));
  });
}
