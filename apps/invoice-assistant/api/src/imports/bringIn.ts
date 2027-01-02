import { randomUUID } from "node:crypto";
import type { Queries } from "database";
import type { Company, NewSide, Source as SourceName } from "../../../shared/types.ts";
import type { OriginalsSafe } from "../core/originals.ts";
import { hadOf } from "../invoices/same.ts";
import { invoiceKey, type NewInvoice, saveInvoices } from "../invoices/save.ts";
import { type Side, sidesOf, unsureOn } from "../invoices/sides.ts";
import { type ReadInvoice, refuse } from "./source.ts";

export function newSide(read: ReadInvoice, side: "seller" | "buyer"): NewSide {
  const { taxId } = read[side];
  return { ...read[side], canBeAdded: !!read.unsure?.includes(`${side}TaxId`) || (!!taxId && !/\p{L}/u.test(taxId)) };
}

export const invoiceOf = ({ key, pages: _, ...invoice }: ReadInvoice, saved: Pick<NewInvoice, "id" | "owner" | "source" | "importId" | "companyId" | "direction"> & { unsure?: NewInvoice["unsure"] }): NewInvoice => ({
  currency: "PLN", outOfScope: [], paidOn: null, byModel: false, corrected: false, unsure: [], knowsDiscounts: false, ...invoice, ...saved, state: "to_check", sourceKey: key,
});

/**
 * Adds what was read to the Office, or lets it wait for a Company. Under the lock of the Office. `chosen` is the side that a person has just named.
 * When it refuses, it has written nothing yet.
 */
export async function bringIn(on: Queries, safe: OriginalsSafe, { id, source, owner }: { id: string; source: SourceName; owner: string }, read: ReadInvoice, chosen?: Side): Promise<void> {
  const { key, pages = 0, ...invoice } = read;
  const companies = await on.all<Pick<Company, "id" | "name" | "taxId">>(`SELECT id, name, tax_id AS "taxId" FROM companies WHERE owner = $1`, [owner]);
  const all = [...(chosen ? [chosen] : []), ...sidesOf(companies, invoice).filter(({ direction }) => direction !== chosen?.direction)];
  const sides = all.filter(({ companyId }, at) => all.findIndex((one) => one.companyId === companyId) === at);
  if (!sides.length) {
    await on.run("UPDATE imports SET state = 'no_company', read = $2 WHERE id = $1", [id, safe.sealRead(id, read)]);
    return;
  }

  const found = [];
  for (const { byName, ...side } of sides) {
    let had: Awaited<ReturnType<typeof hadOf>>;
    // After a correction of the seller the key of now is not the one that was first read.
    for (const one of new Set([key, ...(invoice.number ? [invoiceKey(invoice)] : [])])) had ??= await hadOf(on, { owner, companyId: side.companyId, source, key: one }, { currency: "PLN", ...invoice });
    if (had?.differs) {
      refuse(`Faktura ${invoice.number} tego sprzedawcy już jest w biurze, z inną datą albo kwotami.`, `The invoice ${invoice.number} of this seller is already in the office, with another date or amounts.`);
    }
    found.push({ side, unsure: unsureOn(invoice.unsure, { ...side, byName }), known: !!had, invoiceId: had?.id ?? randomUUID() });
  }
  await saveInvoices(on, found.filter(({ known }) => !known).map(({ side, unsure, invoiceId }) => invoiceOf(read, { ...side, unsure, id: invoiceId, owner, source, importId: id })));
  await on.run("UPDATE imports SET state = 'done', known = $2, invoice_ids = $3, pages = $4, read = NULL WHERE id = $1", [id, found.every(({ known }) => known), found.map(({ invoiceId }) => invoiceId), pages]);
}
