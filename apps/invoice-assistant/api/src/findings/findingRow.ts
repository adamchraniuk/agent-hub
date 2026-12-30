import { type Both, localeOf, say, spoken } from "language";
import { inLanguage } from "language/server";
import { formatsIn } from "../../../shared/formats.ts";
import type { Finding, InvoicesCard, InvoiceSummary, SaidFinding, SumsFinding } from "../../../shared/types.ts";
import { findingName, sourceName } from "../../../shared/words.ts";
import { isAmountUnread, isUnread, notRead, numberOf, partnerOf } from "../invoices/unread.ts";

const invoiceOf = (invoices: InvoiceSummary[], id: string) => invoices.find((one) => one.id === id)!;
const idsOf = (one: Finding) => (one.kind === "missing" ? one.earlier.map(({ invoiceId }) => invoiceId) : one.invoices);
/** An import may end between the reading of the Invoices and that of the Findings. */
export const openOf = (invoices: InvoiceSummary[], findings: Finding[]) => findings.filter((one) => !one.closed && idsOf(one).every((id) => invoices.some((invoice) => invoice.id === id)));
/** The Invoice that a Finding is about, or the last one before the missing one. */
export const aboutOf = (invoices: InvoiceSummary[], one: Finding) => invoiceOf(invoices, one.kind === "missing" ? one.earlier[0]!.invoiceId : one.invoices[0]!);
export const readCopy = (invoices: InvoiceSummary[], { copies }: Extract<Finding, { kind: "duplicate" }>) => copies.find(({ invoiceId }) => !isAmountUnread(invoiceOf(invoices, invoiceId), "gross"));

/** An Invoice that may be in a sum more than once. */
export interface Doubled {
  finding: Finding;
  invoice: InvoiceSummary;
  many: number;
  /** What the sum has too much, if they are one Invoice. */
  gross: number;
}
/** Among the Invoices of a sum. Not when a person closed the Finding or rejected one of the two. */
export const doubledIn = (counted: InvoiceSummary[], invoices: InvoiceSummary[], findings: Finding[]): Doubled[] => openOf(invoices, findings).flatMap((finding) => {
  const copies = finding.kind === "duplicate" ? counted.filter(({ id }) => finding.invoices.includes(id)) : [];
  const amounts = copies.map(({ gross }) => gross);
  return copies.length > 1 ? [{ finding, invoice: copies[0]!, many: copies.length, gross: amounts.reduce((sum, one) => sum + one, 0) - Math.min(...amounts) }] : [];
});

/** A Finding as one row of a card, in the language that is spoken now. */
export function findingRow(one: Finding, invoices: InvoiceSummary[]): InvoicesCard["rows"][number] & { tag: string } {
  const row = rowOf(one, invoices);
  return one.month ? row : { ...row, detail: `${row.detail} · ${notRead("issuedOn")}` };
}

type InLine = NonNullable<SumsFinding["parts"][number]["line"]>;
export const givenBy = ({ discount }: InLine) => (discount ? say("z ilości, ceny i rabatu wychodzi", "its quantity, price and discount give") : say("z ilości i ceny wychodzi", "its quantity and price give"));

function rowOf(one: Finding, invoices: InvoiceSummary[]): InvoicesCard["rows"][number] & { tag: string } {
  const { day, money, month } = formatsIn(localeOf(spoken()));
  const about = aboutOf(invoices, one);
  const number = numberOf(about);
  const amount = (value: number, currency?: string) => (isAmountUnread(about, "gross") ? "" : money(value, currency));
  const row = { title: partnerOf(about), tag: findingName(say)[one.kind], invoice: about.id };
  switch (one.kind) {
    case "duplicate": {
      const copy = readCopy(invoices, one);
      return { ...row, detail: `${number} · ${one.copies.map(({ source }) => sourceName(say)[source]).join(", ")}`, amount: copy ? money(copy.gross, copy.currency) : "" };
    }
    case "sums": {
      const { part, line, stated, counted } = one.parts[0]!;
      const where = line && `${part === "net" ? say("netto w pozycji", "net of line") : say("VAT w pozycji", "VAT of line")} ${line.at}, `;
      const should = isUnread(about, "currency") ? notRead("currency") : `${where ?? ""}${line && part === "net" ? givenBy(line) : say("powinno być", "should be")} ${money(counted)}`;
      return { ...row, detail: `${number} · ${should}`, amount: amount(stated) };
    }
    case "tax_id": return { ...row, detail: `${number} · ${say("NIP", "Tax no.")} ${one.taxId}`, amount: "" };
    case "missing": return { ...row, detail: `${month(one.month)} · ${say("ostatnia", "the last one")}: ${number}`, amount: amount(about.gross, about.currency) };
    case "unpaid": return { ...row, detail: `${number} · ${say("termin", "due")} ${day(one.dueOn)}`, amount: amount(one.gross) };
  }
}

export const inBoth = <T>(make: () => T): Both<T> => ({ pl: inLanguage("pl", make), en: inLanguage("en", make) });

/** What a kept result holds about a Finding. */
export function saidFinding(one: Finding, invoices: InvoiceSummary[]): SaidFinding {
  const { invoice } = findingRow(one, invoices);
  return { said: inBoth(() => { const { title, tag, detail, amount } = findingRow(one, invoices); return { title, tag, detail, amount }; }), ...(invoice && { invoice }) };
}
