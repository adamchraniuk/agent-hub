import { warsawDay } from "../../../shared/day.ts";
import type { Customer, InvoiceParty, OrderRequest, SalesInvoice } from "../../../shared/types.ts";
import { totalFor } from "./availability.ts";
import { grossTotal, VAT_RATE } from "./catalogue.ts";

const SELLER: InvoiceParty = { name: "Northdesk", taxId: "0052601817", address: "ul. Magazynowa 14, 00-010 Warszawa" };
const DAYS_TO_PAY = 14;

function amounts(net: number, gross: number) {
  return { net, vat: (Math.round(gross * 100) - Math.round(net * 100)) / 100, gross };
}

function daysAfter(day: string, count: number): string {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + count);
  return date.toISOString().slice(0, 10);
}

/** Made only of the request and its account, neither of which changes after the decision, so it is the same every time. */
export function salesInvoice(request: OrderRequest, { company, taxId, city, address }: Customer): SalesInvoice {
  const issuedOn = warsawDay(new Date(request.decidedAt ?? request.createdAt));
  return {
    requestId: request.id,
    number: `ND/${issuedOn.slice(0, 4)}/${issuedOn.slice(5, 7)}/${request.id.replace(/^OR-/, "")}`,
    issuedOn,
    dueOn: daysAfter(issuedOn, DAYS_TO_PAY),
    seller: SELLER,
    buyer: { name: company, taxId, address: address ? `${address.street}, ${address.postalCode} ${city}` : city },
    lines: request.lines.map(({ namePl, unitPl, quantity, unitPrice }) => {
      const net = totalFor(quantity, unitPrice);
      return { name: namePl, unit: unitPl, quantity, unitPrice, vatRate: VAT_RATE, ...amounts(net, grossTotal(net)) };
    }),
    ...amounts(request.total, request.totalGross),
  };
}
