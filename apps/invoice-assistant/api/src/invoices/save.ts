import { json, type Queries } from "database";
import type { Invoice } from "../../../shared/types.ts";
import { type Contents, savePassages } from "../contents/passages.ts";

export type NewInvoice = Omit<Invoice, "partner" | "original" | "pages" | "category" | "attention" | "findings" | "texts"> & {
  owner: string;
  /** The same Invoice from the same Source has the same one. */
  sourceKey: string;
  importId: string | null;
} & Pick<Contents, "texts">;

/** KSeF tells Invoices apart by the same values. The name is for one without a tax number. */
export const invoiceKey = ({ seller, number }: Pick<Invoice, "seller" | "number">) => `${seller.taxId || seller.name}/${number}`;

/** The same of an Invoice as it is now, after a person corrected it. */
export const KEY_NOW = "COALESCE(NULLIF(seller->>'taxId', ''), seller->>'name') || '/' || number";

export async function saveInvoices(on: Queries, invoices: NewInvoice[]): Promise<void> {
  const rows = invoices.map(({ companyId, issuedOn, soldOn, dueOn, sourceKey, importId, paidOn, outOfScope, byModel, ...rest }) => ({
    ...rest, by_model: byModel, company_id: companyId, issued_on: issuedOn, sold_on: soldOn, due_on: dueOn, source_key: sourceKey, import_id: importId, has_passages: true, passage_tries: 0, paid_on: paidOn, out_of_scope: outOfScope,
  }));
  await on.run("INSERT INTO invoices SELECT * FROM jsonb_populate_recordset(NULL::invoices, $1)", [json(rows)]);
  await saveLines(on, invoices);
  await savePassages(on, invoices);
}

export async function saveLines(on: Queries, invoices: Pick<NewInvoice, "id" | "lines">[]): Promise<void> {
  const lines = invoices.flatMap(({ id, lines }) => lines.map(({ unitPrice, vatRate, ...line }, position) => ({ ...line, invoice_id: id, position, unit_price: unitPrice, vat_rate: vatRate })));
  await on.run("INSERT INTO invoice_lines SELECT * FROM jsonb_populate_recordset(NULL::invoice_lines, $1)", [json(lines)]);
}
