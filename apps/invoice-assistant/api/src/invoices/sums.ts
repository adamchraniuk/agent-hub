import { isCounted, isWaiting } from "../../../shared/counted.ts";
import type { Direction, InvoiceSummary, Sums, Waiting } from "../../../shared/types.ts";
import { isUnread, mayMatch, monthOf } from "./unread.ts";

export { isCounted, isWaiting };

/** With a month (YYYY-MM) also those that only may be of it, because their date was not read. */
export function waitingOf(invoices: InvoiceSummary[], month?: string): Waiting {
  const waiting = invoices.filter((one) => isWaiting(one) && (!month || mayMatch(one, "issuedOn", monthOf(one) === month)));
  return { waiting: waiting.length, undated: month ? waiting.filter((one) => isUnread(one, "issuedOn")).length : 0 };
}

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
