import { type InvoiceSummary, type Source, STATES, STOPS_APPROVAL, type Sums } from "../../../shared/types";
import { isCounted } from "../../../shared/counted";

/** The states of the hub's View, and two more that only this screen has. */
export const SHOWN = ["", "attention", "unsure", ...STATES] as const;
export type Shown = (typeof SHOWN)[number];
export const shownOf = (value: string | null): Shown => SHOWN.find((one) => one === value) ?? "";

/** What a model read has to be seen by a person first, so it is marked one by one. */
export const isClean = ({ state, attention, outOfScope, unsure, byModel, corrected }: InvoiceSummary) => state === "to_check" && (!byModel || corrected) && !unsure.length && !outOfScope.length && !attention.some((kind) => STOPS_APPROVAL.includes(kind));

export const isShown = (one: InvoiceSummary, shown: Shown) =>
  shown === "" || (shown === "attention" ? one.attention.length > 0 : shown === "unsure" ? one.unsure.length > 0 : one.state === shown);

const plain = (text: string) => text.toLowerCase().replace(/[\s\u00a0\u202f]/g, "");
/** Words of the partner or the number, or an amount typed with or without spaces. */
export const isFound = (sought: string, ...texts: string[]) => texts.some((text) => plain(text).includes(plain(sought)));

export function sumsOf(invoices: InvoiceSummary[]): Record<"sales" | "cost", Sums> {
  const sums = { sales: { net: 0, vat: 0, gross: 0 }, cost: { net: 0, vat: 0, gross: 0 } };
  for (const one of invoices.filter(isCounted)) for (const part of ["net", "vat", "gross"] as const) sums[one.direction][part] += one[part];
  return sums;
}

export interface Filters {
  shown: Shown;
  source: Source | null;
  sought: string;
}
