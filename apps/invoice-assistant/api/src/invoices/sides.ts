import type { Company, Direction, Invoice, Unsure } from "../../../shared/types.ts";

export interface Side {
  direction: Direction;
  companyId: string;
  /** Found by its name only, so its tax number needs a look. */
  byName: boolean;
}

/** What a person has to look at on this side: also the number of a Company that was found only by its name, and no date of payment of a sale, because payments are followed only for costs. */
export const unsureOn = (unsure: Unsure[] = [], { direction, byName }: Pick<Side, "direction" | "byName">): Unsure[] =>
  [...new Set([...unsure.filter((name) => direction === "cost" || name !== "paidOn"), ...(byName ? [direction === "sales" ? "sellerTaxId" as const : "buyerTaxId" as const] : [])])];

export const plain = (name: string) => name.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

/** Whose Invoice it is. A name decides only when a model read it, because the model or the supplier may be wrong about a digit. */
export function sidesOf(companies: Pick<Company, "id" | "name" | "taxId">[], invoice: Pick<Invoice, "seller" | "buyer"> & { byModel?: boolean }): Side[] {
  const by = (is: (company: (typeof companies)[number], side: Invoice["seller"]) => boolean, byName: boolean) =>
    ([["sales", invoice.seller], ["cost", invoice.buyer]] as const).flatMap(([direction, side]) => companies.filter((company) => is(company, side)).map(({ id }) => ({ direction, companyId: id, byName })));
  const sure = by((company, { taxId }) => company.taxId === taxId, false);
  return sure.length || !invoice.byModel ? sure : by((company, { name }) => !!plain(name) && plain(company.name) === plain(name), true);
}
