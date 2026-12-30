import type { Direction, InvoiceSummary, Sums } from "../../../shared/types.ts";

/** Rejected Invoices and those out of scope are on the list, but in no sum. */
export const isCounted = ({ state, outOfScope }: Pick<InvoiceSummary, "state" | "outOfScope">) => state !== "rejected" && !outOfScope.length;

export function sumsOf(invoices: InvoiceSummary[], direction: Direction): Sums {
  const sums = { net: 0, vat: 0, gross: 0 };
  for (const one of invoices) {
    if (one.direction !== direction || !isCounted(one)) continue;
    sums.net += one.net;
    sums.vat += one.vat;
    sums.gross += one.gross;
  }
  return sums;
}
