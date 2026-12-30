import type { VatRate } from "../../../shared/types.ts";

const PERCENT: Record<VatRate, number> = { "23": 23, "8": 8, "5": 5, "0": 0, exempt: 0 };

/** Of an amount in grosze. */
export const vatOf = (net: number, rate: VatRate): number => Math.round((net * PERCENT[rate]) / 100);
