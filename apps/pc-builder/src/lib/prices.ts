import { z } from "zod";
import type { Kind, Part, PriceInfo } from "./types";

/** Agreed estimate: the usual price in US shops, without tax there, changed to zloty with Polish VAT. */
export const VAT = 0.23;
export const inZloty = (usd: number, rate: number) => Math.round(usd * rate * (1 + VAT));

export const offersSchema = z.object({
  from: z.iso.date(), to: z.iso.date(),
  products: z.array(z.object({ part_number: z.string().nullable(), typical_price_end: z.number().positive().nullable() })),
});
export type Offers = z.infer<typeof offersSchema>;

export const PRICE_FILES: Partial<Record<Kind, string[]>> = {
  cpu: ["cpu"], motherboard: ["motherboards"], ram: ["rams"], gpu: ["rtx", "vga"], storage: ["ssd"], psu: ["psu"], case: ["pccase"],
};

/** A part that is not on this week's list keeps no old price, because an old price would look current. */
export function withPrices(parts: Part[], files: Record<string, Offers>, rate: number): Part[] {
  return parts.map((part) => {
    const names = PRICE_FILES[part.kind];
    if (!names) return part;
    const offer = names.flatMap((n) => files[n]?.products ?? []).find((p) => p.part_number === part.partNumber && p.typical_price_end);
    return { ...part, price: offer ? inZloty(offer.typical_price_end!, rate) : null };
  });
}

export const priceInfo = (files: Record<string, Offers>, usdPln: number, rateDate: string): PriceInfo => {
  const all = Object.values(files);
  return { from: all.map((f) => f.from).sort()[0]!, to: all.map((f) => f.to).sort()[0]!, usdPln, rateDate, vat: VAT };
};
