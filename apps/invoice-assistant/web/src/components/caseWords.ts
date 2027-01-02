import type { Language } from "language";
import { type InvoiceState, STOPS_APPROVAL } from "../../../shared/types";
import type { Case } from "../../../shared/cases";
import { findingLine, findingTitle, formats } from "./words";

type Say = (pl: string, en: string) => string;

export const caseName = (say: Say, { invoice, finding }: Case) => (invoice ?? finding).partner || say("Nie odczytano nazwy", "The name was not read");

export function caseLine(say: Say, language: Language, { invoice, open }: Case): string {
  if (open[0]) return findingLine(say, language, open[0]);
  if (invoice!.unsure.length) return say("do uzupełnienia", "to fill in");
  return `${say("do sprawdzenia", "to check")}, ${formats(language).money(invoice!.gross, invoice!.currency)}`;
}

/** What the person has to settle, as a question. */
export function caseQuestion(say: Say, language: Language, one: Case, state?: InvoiceState): string {
  const { invoice, open } = one;
  const name = caseName(say, one);
  const stopping = open.find(({ kind }) => STOPS_APPROVAL.includes(kind));
  const first = open[0];
  if (first?.kind === "missing") return say(`Gdzie jest faktura od ${name} za ${formats(language).month(first.month)}?`, `Where is the invoice of ${name} for ${formats(language).month(first.month)}?`);
  if (stopping) return `${findingTitle(say, stopping.kind)}. ${say("Co zrobić z tą fakturą?", "What to do with this invoice?")}`;
  if (state && state !== "to_check" && first?.kind === "unpaid") return say(`Czy faktura od ${name} jest zapłacona?`, `Is the invoice of ${name} paid?`);
  if (state && state !== "to_check") return `${first ? findingTitle(say, first.kind) : say("Decyzja zapadła", "Decided")}: ${name}`;
  if (invoice?.unsure.length) return say(`Czego model nie odczytał na fakturze: ${name}?`, `What did the model not read on the invoice: ${name}?`);
  if (!invoice) return `${findingTitle(say, first!.kind)}: ${name}`;
  return invoice.direction === "sales" ? say(`Zatwierdzić sprzedaż dla ${name}?`, `Approve the sale to ${name}?`) : say(`Zatwierdzić koszt od ${name}?`, `Approve the cost from ${name}?`);
}
