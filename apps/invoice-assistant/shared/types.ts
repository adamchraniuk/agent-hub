export const STATES = ["to_check", "approved", "rejected"] as const;
export type InvoiceState = (typeof STATES)[number];

export const SOURCES = ["northdesk", "ksef", "file"] as const;
export type Source = (typeof SOURCES)[number];

export type Direction = "sales" | "cost";
export type VatRate = "23" | "8" | "5" | "0" | "exempt";

export interface Party {
  name: string;
  taxId: string;
  address: string;
}

export interface Company extends Party {
  id: string;
}

export interface Office {
  companies: Company[];
  /** YYYY-MM, those with Invoices, from the newest. */
  months: string[];
}

/** All in whole grosze. */
export interface Sums {
  net: number;
  vat: number;
  gross: number;
}

export interface InvoiceSummary extends Sums {
  id: string;
  companyId: string;
  direction: Direction;
  number: string;
  /** The other side: the buyer of a sales Invoice, the supplier of a cost one. */
  partner: string;
  state: InvoiceState;
  source: Source;
  /** YYYY-MM-DD */
  issuedOn: string;
  dueOn: string;
}

export interface InvoiceList {
  invoices: InvoiceSummary[];
  /** Of the listed Invoices without the rejected ones. */
  sums: Record<Direction, Sums>;
}

export interface Line extends Sums {
  name: string;
  quantity: number;
  unit: string;
  unitPrice: number;
  vatRate: VatRate;
}

export interface Invoice extends InvoiceSummary {
  soldOn: string;
  seller: Party;
  buyer: Party;
  lines: Line[];
}
