import { json, type Queries } from "database";
import type { Invoice } from "../../../shared/types.ts";

export type NewInvoice = Omit<Invoice, "partner" | "original" | "category" | "attention" | "findings"> & {
  owner: string;
  /** The same Invoice from the same Source has the same one. */
  sourceKey: string;
  importId: string | null;
};

/** KSeF tells Invoices apart by the same values. */
export const invoiceKey = ({ seller, number }: Pick<Invoice, "seller" | "number">) => `${seller.taxId}/${number}`;

export async function saveInvoices(on: Queries, invoices: NewInvoice[]): Promise<void> {
  const rows = invoices.map(({ companyId, issuedOn, soldOn, dueOn, sourceKey, importId, paidOn, outOfScope, ...rest }) => ({
    ...rest, company_id: companyId, issued_on: issuedOn, sold_on: soldOn, due_on: dueOn, source_key: sourceKey, import_id: importId, paid_on: paidOn, out_of_scope: outOfScope,
  }));
  const lines = invoices.flatMap(({ id, lines }) => lines.map(({ unitPrice, vatRate, ...line }, position) => ({ ...line, invoice_id: id, position, unit_price: unitPrice, vat_rate: vatRate })));
  await on.run("INSERT INTO invoices SELECT * FROM jsonb_populate_recordset(NULL::invoices, $1)", [json(rows)]);
  await on.run("INSERT INTO invoice_lines SELECT * FROM jsonb_populate_recordset(NULL::invoice_lines, $1)", [json(lines)]);
}
