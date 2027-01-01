import type { Route } from "@playwright/test";
import type { AgentTools, CatalogueItem, ChatOrderRequest } from "../shared/types.ts";

type Chunk = Record<string, unknown> & { type: string };
type Tool = keyof AgentTools;

const input = (toolCallId: string, toolName: Tool, value: unknown): Chunk[] => [{ type: "start-step" }, { type: "tool-input-available", toolCallId, toolName, input: value }];
const result = <Name extends Tool>(id: string, name: Name, asked: AgentTools[Name]["input"], output: AgentTools[Name]["output"]): Chunk[] => [...input(id, name, asked), { type: "tool-output-available", toolCallId: id, output }, { type: "finish-step" }];
const asks = <Name extends Tool>(id: string, name: Name, asked: AgentTools[Name]["input"]): Chunk[] => [...input(id, name, asked), { type: "tool-approval-request", approvalId: `approve-${id}`, toolCallId: id }, { type: "finish-step" }];

/** An answer of the assistant for the cases that the model of the test server does not play. */
export const answers = (chunks: Chunk[]) => (route: Route) =>
  route.fulfill({
    headers: { "content-type": "text/event-stream", "x-vercel-ai-ui-message-stream": "v1" },
    body: `${[{ type: "start" }, ...chunks, { type: "finish" }].map((chunk) => `data: ${JSON.stringify(chunk)}\n\n`).join("")}data: [DONE]\n\n`,
  });

const paper: CatalogueItem = { sku: "PAP-A4-080", name: "Copy paper A4 80 g, white", namePl: "Papier ksero A4 80 g, biały", category: "paper", unit: "ream", unitPl: "ryza (500 ark.)", unitPrice: 18.9, unitPriceGross: 23.25, available: 200 };
const marker: CatalogueItem = { sku: "WRI-PM-BLK", name: "Permanent marker, black", namePl: "Marker permanentny, czarny", category: "writing", unit: "box of 12", unitPl: "pudełko (12 szt.)", piecesPerUnit: 12, unitPrice: 24, unitPriceGross: 29.52, available: 2 };
const customer = { id: "CUS-0005", company: "Amber Quay Logistics S.A.", city: "Gdańsk" };

const sent: ChatOrderRequest = {
  id: "OR-TEST01",
  customer,
  verification: "registered_email",
  delivery: { recipient: customer.company, street: "ul. Elbląska 66", postalCode: "80-718", city: "Gdańsk" },
  lines: [{ sku: paper.sku, name: paper.name, namePl: paper.namePl, unitPl: paper.unitPl, quantity: 20, unitPrice: 18.9, fromStock: 20, toOrder: 0 }],
  total: 378,
  totalGross: 464.94,
  expectedDate: "2027-01-04",
  deliveryDate: "2027-01-05",
  status: "open",
  createdAt: "2026-12-30T10:00:00.000Z",
};

export const CHANGED_ORDER: Chunk[] = [
  ...result("sent", "requestOrder", { customerId: customer.id, proof: "piotr.modrzew@amber-quay-logistics.example.com", delivery: { accountAddress: true }, lines: [{ sku: paper.sku, quantity: 20 }] }, { request: sent }),
  ...result("check", "checkAvailability", { product: "marker", quantity: 5 }, { status: "partial", requestedQuantity: 5, product: marker, availableNow: 2, missing: 3, total: 120, totalGross: 147.6, vatRate: 0.23, shipDate: "2027-01-08", deliveryDate: "2027-01-11", orderOption: { quantity: 10, source: "supplier_order", expectedDate: "2027-01-08" } }),
  ...asks("change", "amendOrderRequest", { requestId: sent.id, proof: "piotr.modrzew@amber-quay-logistics.example.com", lines: [{ sku: marker.sku, quantity: 5 }], delivery: { recipient: "Amber Quay, oddział", street: "ul. Prosta 5", postalCode: "00-838", city: "Warszawa" } }),
];

export const NEW_CUSTOMER: Chunk[] = [
  ...result("check", "checkAvailability", { product: "papier A4", quantity: 2 }, { status: "available", requestedQuantity: 2, product: paper, availableNow: 200, total: 37.8, totalGross: 46.49, vatRate: 0.23, shipDate: "2026-12-31", deliveryDate: "2027-01-04" }),
  ...asks("order", "requestOrder", { proof: "ewa@pracownia-lipa.example.com", newCustomer: { company: "Pracownia Lipa", city: "Kraków", contactName: "Ewa Lipa", phone: "600 100 200" }, delivery: { recipient: "Ewa Lipa", street: "ul. Długa 8", postalCode: "31-147", city: "Kraków" }, lines: [{ sku: paper.sku, quantity: 2 }] }),
];

export const WITHDRAWN: Chunk[] = result("withdraw", "cancelOrderRequest", { requestId: sent.id, proof: "piotr.modrzew@amber-quay-logistics.example.com" }, { request: { ...sent, status: "cancelled" } });
