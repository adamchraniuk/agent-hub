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
  dueOn: string | null;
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
  /** In grosze as well, but it may have a part of one: 12.17 is 0,1217 zł. */
  unitPrice: number;
  vatRate: VatRate;
}

export interface Invoice extends InvoiceSummary {
  soldOn: string;
  seller: Party;
  buyer: Party;
  lines: Line[];
  /** The name of the file from which it was read. */
  original: string | null;
}

/** As in KSeF, for an e-invoice without attachments. */
export const MAX_FILE_BYTES = 1_000_000;

export type ImportState = "waiting" | "reading" | "done" | "failed";

/** One file, or one document of another Source, on its way to the Office. */
export interface Import {
  id: string;
  source: Source;
  name: string;
  state: ImportState;
  /** Why it failed. */
  error: string | null;
  /** The Office already had this Invoice from this Source, so nothing was added. */
  known: boolean;
  /** Two, when both sides are Companies of the Office. */
  invoices: { id: string; companyId: string; number: string }[];
}

export interface ImportList {
  /** From the newest. */
  imports: Import[];
}

export interface Imports extends ImportList {
  /** Those from which this person may import. */
  sources: Source[];
}

export interface Imported extends ImportList {
  /** How many of them were not known before. */
  fresh: number;
}
