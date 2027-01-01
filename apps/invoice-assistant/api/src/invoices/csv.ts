import { say } from "language";
import type { Invoice } from "../../../shared/types.ts";
import { directionName, outOfScopeName, sourceName } from "../../../shared/words.ts";

export type Row = Omit<Invoice, "attention" | "category" | "findings" | "ifPaid" | "decisions" | "lines" | "original"> & { company: string };

/** A spreadsheet runs a text that starts so, and an apostrophe stops it. */
const FORMULA = /^\s*[=+\-@\t\r＝＋－＠]/;
const quoted = (text: string) => (/[;"\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text);
const text = (value: string) => quoted(FORMULA.test(value) ? `'${value}` : value);
const money = (grosze: number) => (grosze / 100).toFixed(2).replace(".", ",");
/** With dashes, because a spreadsheet drops the zeros at the start of a number. */
const taxId = (value: string) => text(value.replace(/^(\d{3})(\d{3})(\d{2})(\d{2})$/, "$1-$2-$3-$4"));

/** For a Polish spreadsheet in both languages: semicolons, decimal commas, and a mark at the start that says UTF-8. */
export function csvOf(rows: Row[]): string {
  const head = [
    say("Firma", "Company"), say("Rodzaj", "Kind"), say("Numer", "Number"), say("Wystawiona", "Issued"), say("Sprzedaż", "Sold"), say("Termin płatności", "Payment due"), say("Zapłacona", "Paid"),
    say("Sprzedawca", "Seller"), say("NIP sprzedawcy", "Seller's tax no."), say("Nabywca", "Buyer"), say("NIP nabywcy", "Buyer's tax no."),
    say("Netto", "Net"), "VAT", say("Brutto", "Gross"), say("Waluta", "Currency"), say("Źródło", "Source"), say("Poza zakresem", "Out of scope"),
  ];
  const body = rows.map((one) => [
    text(one.company), directionName(say)[one.direction], text(one.number), one.issuedOn, one.soldOn ?? "", one.dueOn ?? "", one.paidOn ?? "",
    text(one.seller.name), taxId(one.seller.taxId), text(one.buyer.name), taxId(one.buyer.taxId),
    money(one.net), money(one.vat), money(one.gross), one.currency, sourceName(say)[one.source], one.outOfScope.map((why) => outOfScopeName(say)[why]).join(", "),
  ]);
  return `\uFEFF${[head, ...body].map((cells) => `${cells.join(";")}\r\n`).join("")}`;
}
