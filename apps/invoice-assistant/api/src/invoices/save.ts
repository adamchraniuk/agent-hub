import { json, type Queries } from "database";
import type { Company, Invoice } from "../../../shared/types.ts";
import { type Contents, savePassages } from "../contents/passages.ts";

export type NewInvoice = Omit<Invoice, "partner" | "original" | "pages" | "category" | "attention" | "findings" | "ifPaid" | "decisions" | "texts"> & {
  knowsDiscounts: boolean;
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
  const rows = invoices.map(({ companyId, issuedOn, soldOn, dueOn, sourceKey, importId, paidOn, outOfScope, byModel, knowsDiscounts, ...rest }) => ({
    ...rest, by_model: byModel, knows_discounts: knowsDiscounts, company_id: companyId, issued_on: issuedOn, sold_on: soldOn, due_on: dueOn, source_key: sourceKey, import_id: importId, has_passages: true, passage_tries: 0, paid_on: paidOn, stated_paid_on: paidOn, out_of_scope: outOfScope,
  }));
  await on.run("INSERT INTO invoices SELECT * FROM jsonb_populate_recordset(NULL::invoices, $1)", [json(rows)]);
  await saveLines(on, invoices);
  await savePassages(on, invoices);
}

/**
 * What the Office already has with this side comes to its new Company too, as if the Company had been there from the start.
 * Under the lock of the Office.
 */
export async function shareWith(on: Queries, owner: string, { id, taxId }: Pick<Company, "id" | "taxId">): Promise<number> {
  const copies = await on.all<{ from: string; to: string }>(
    `SELECT DISTINCT ON (source, source_key) id AS "from", gen_random_uuid() AS "to" FROM invoices
     WHERE owner = $1 AND state <> 'rejected' AND (CASE direction WHEN 'sales' THEN buyer ELSE seller END)->>'taxId' = $2 ORDER BY source, source_key, id`,
    [owner, taxId],
  );
  await copyToOtherSide(on, owner, copies, id);
  return copies.length;
}

/** For the Company that is the other side of the same Invoices. The copies are to check. `sourceKey` when theirs is taken there. */
export async function copyToOtherSide(on: Queries, owner: string, copies: { from: string; to: string }[], companyId: string, sourceKey?: string): Promise<void> {
  const COPIES = `jsonb_to_recordset($1) AS copy ("from" UUID, "to" UUID)`;
  await on.run(
    `INSERT INTO invoices SELECT (jsonb_populate_record(one, jsonb_build_object('id', "to", 'company_id', $2::uuid, 'state', 'to_check', 'direction', CASE direction WHEN 'sales' THEN 'cost' ELSE 'sales' END, 'source_key', COALESCE($3, source_key)))).*
     FROM invoices AS one JOIN ${COPIES} ON one.id = "from"`,
    [json(copies), companyId, sourceKey ?? null],
  );
  for (const table of ["invoice_lines", "passages"]) {
    await on.run(`INSERT INTO ${table} SELECT (jsonb_populate_record(one, jsonb_build_object('invoice_id', "to"))).* FROM ${table} AS one JOIN ${COPIES} ON one.invoice_id = "from"`, [json(copies)]);
  }
  await on.run(`UPDATE imports SET invoice_ids = invoice_ids || "to" FROM ${COPIES} WHERE imports.owner = $2 AND "from" = ANY (invoice_ids)`, [json(copies), owner]);
}

export async function saveLines(on: Queries, invoices: Pick<NewInvoice, "id" | "lines">[]): Promise<void> {
  const lines = invoices.flatMap(({ id, lines }) => lines.map(({ unitPrice, vatRate, ...line }, position) => ({ ...line, invoice_id: id, position, unit_price: unitPrice, vat_rate: vatRate })));
  await on.run("INSERT INTO invoice_lines SELECT * FROM jsonb_populate_recordset(NULL::invoice_lines, $1)", [json(lines)]);
}
