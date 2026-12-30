import type { Queries } from "database";
import type { Invoice, InvoiceState, Source } from "../../../shared/types.ts";
import { KEY_NOW } from "./save.ts";
import { plain } from "./sides.ts";

type Content = Pick<Invoice, "issuedOn" | "soldOn" | "dueOn" | "net" | "vat" | "gross" | "currency" | "seller" | "buyer" | "lines"> & { byModel?: boolean };
type Had = Content & { id: string; state: InvoiceState };

/** A model may read a name in another way each time, so names count only when no model read them. */
function contentOf({ issuedOn, soldOn, dueOn, net, vat, gross, currency, seller, buyer, lines }: Content, names: boolean): string {
  const name = (text: string) => (names ? plain(text) : "");
  return JSON.stringify([
    issuedOn, soldOn, dueOn, net, vat, gross, currency, seller.taxId, buyer.taxId, name(seller.name), name(buyer.name),
    lines.map((line) => [name(line.name), line.quantity, line.unitPrice, line.vatRate, line.net, line.vat]),
  ]);
}

/**
 * What a Company already has under the key of an Invoice from this Source: the one with the same content, also when it is rejected,
 * or else the one that is not rejected. A rejected one with other values does not count.
 */
export async function hadOf(on: Queries, at: { owner: string; companyId: string; source: Source; key: string }, invoice: Content): Promise<{ id: string; differs: boolean } | undefined> {
  const all = await on.all<Had>(
    `SELECT id, state, issued_on::text AS "issuedOn", sold_on::text AS "soldOn", due_on::text AS "dueOn", net, vat, gross, currency, seller, buyer, by_model AS "byModel",
       (SELECT COALESCE(json_agg(json_build_object('name', name, 'quantity', quantity::float8, 'unitPrice', unit_price::float8, 'vatRate', vat_rate, 'net', net, 'vat', vat) ORDER BY position), '[]') FROM invoice_lines WHERE invoice_id = invoices.id) AS lines
     FROM invoices WHERE owner = $1 AND company_id = $2 AND source = $3 AND (source_key = $4 OR ${KEY_NOW} = $4) ORDER BY state = 'rejected'`,
    [at.owner, at.companyId, at.source, at.key],
  );
  const same = all.find((one) => {
    const names = !one.byModel && !invoice.byModel;
    return contentOf(one, names) === contentOf(invoice, names);
  });
  if (same) return { id: same.id, differs: false };
  const live = all.find(({ state }) => state !== "rejected");
  return live && { id: live.id, differs: (["issuedOn", "net", "vat", "gross"] as const).some((part) => live[part] !== invoice[part]) };
}
