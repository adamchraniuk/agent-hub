import sharp from "sharp";
import type { Paper } from "../evals/paper.ts";
import { pdfOf } from "../evals/paper.ts";
import { scanned } from "../evals/picture.ts";

/** A cost of the bakery from the demo data. */
export const paper: Paper = {
  layout: "classic", title: "Faktura VAT", number: "SK/12/2026/7", issuedOn: "2026-12-10", soldOn: "2026-12-09", dueOn: "2026-12-24", paidOn: null, currency: "PLN",
  seller: { name: "Stolarnia Bury Kos", taxId: "0067708533", address: "ul. Dębowa 4, 00-030 Warszawa" },
  buyer: { name: "Kwarcowa Piekarnia", taxId: "0048757499", address: "ul. Drożdżowa 5, 00-011 Warszawa" },
  lines: [{ name: "Skrzynka na chleb", quantity: 40, unit: "szt.", unitPrice: 5000, vatRate: "23", net: 200000, vat: 46000, gross: 246000 }],
  net: 200000, vat: 46000, gross: 246000,
};

/** Of nobody in the demo data. It is samples/new-company.pdf. */
export const strangers: Paper = {
  ...paper, number: "TD/2026/12/41",
  seller: { name: "Tartak Stary Dąb", taxId: "0051282505", address: "ul. Leśna 2, 00-031 Warszawa" },
  buyer: { name: "Pracownia Cicha Sowa", taxId: "0051203316", address: "ul. Piórkowa 9, 00-032 Warszawa" },
};

/** What a model that reads everything right says about it. */
export const answerOf = ({ number, issuedOn, soldOn, dueOn, paidOn, currency, seller, buyer, lines, net, vat, gross, note }: Paper) => ({
  kind: "invoice", number, issuedOn, soldOn, dueOn, paidOn, leftToPay: null as string | null, currency, seller, buyer, specialProcedure: false,
  lines: lines.map((line) => ({ ...line, quantity: String(line.quantity), unitPrice: zloty(line.unitPrice), net: zloty(line.net), vat: zloty(line.vat), gross: zloty(line.gross) })),
  net: zloty(net), vat: zloty(vat), gross: zloty(gross), notes: note ? [note] : [],
});
const zloty = (grosze: number) => (grosze / 100).toFixed(2);

export async function scanOf(format: "pdf" | "jpeg" | "png" | "webp", of: Paper = paper): Promise<Uint8Array<ArrayBuffer>> {
  const { pdf, image } = await scanned(await pdfOf(of));
  return format === "pdf" ? pdf() : new Uint8Array(await sharp(image).toFormat(format).toBuffer());
}
