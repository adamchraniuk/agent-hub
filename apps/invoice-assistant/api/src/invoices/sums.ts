import type { Direction, InvoiceSummary, Sums, Waiting } from "../../../shared/types.ts";

const mayCount = ({ state, outOfScope }: Pick<InvoiceSummary, "state" | "outOfScope">) => state !== "rejected" && !outOfScope.length;

/** The one rule for the list, the agent and the Month Report: rejected Invoices, those out of scope and those with any value that was not read are in no sum. */
export const isCounted = (one: Pick<InvoiceSummary, "state" | "outOfScope" | "unsure">) => mayCount(one) && !one.unsure.length;
/** Will be in the sums when a person fills in what was not read. */
export const isWaiting = (one: Pick<InvoiceSummary, "state" | "outOfScope" | "unsure">) => mayCount(one) && one.unsure.length > 0;

const isUndated = ({ unsure }: InvoiceSummary) => unsure.includes("issuedOn");
/** An Invoice without a read date holds the day of its import, which says nothing about its month (YYYY-MM). */
export const isOf = (one: InvoiceSummary, month: string) => !isUndated(one) && one.issuedOn.startsWith(month);

/** With a month (YYYY-MM) also those that only may be of it, because their date was not read. */
export function waitingOf(invoices: InvoiceSummary[], month?: string): Waiting {
  const waiting = invoices.filter((one) => isWaiting(one) && (!month || isUndated(one) || isOf(one, month)));
  return { waiting: waiting.length, undated: month ? waiting.filter(isUndated).length : 0 };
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
