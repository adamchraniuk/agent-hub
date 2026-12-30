import type { InvoiceSummary } from "./types.ts";

type Counting = Pick<InvoiceSummary, "state" | "outOfScope" | "unsure">;
const mayCount = ({ state, outOfScope }: Counting) => state !== "rejected" && !outOfScope.length;

/** The one rule for the list, the agent and the Month Report: rejected Invoices, those out of scope and those with any value that was not read are in no sum. */
export const isCounted = (one: Counting) => mayCount(one) && !one.unsure.length;
/** Will be in the sums when a person fills in what was not read. */
export const isWaiting = (one: Counting) => mayCount(one) && one.unsure.length > 0;
