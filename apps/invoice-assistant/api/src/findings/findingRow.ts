import { localeOf, say, spoken } from "language";
import { formatsIn } from "../../../shared/formats.ts";
import type { Finding, InvoicesCard } from "../../../shared/types.ts";
import { findingName, numberName, sourceName } from "../../../shared/words.ts";

/** A Finding as one row of a card, in the language that is spoken now. */
export function findingRow(one: Finding): InvoicesCard["rows"][number] & { tag: string } {
  const { day, money, month } = formatsIn(localeOf(spoken()));
  const number = "number" in one ? numberName(say, one) : "";
  const row = { title: one.partner, tag: findingName(say)[one.kind], invoice: one.invoices[0] };
  switch (one.kind) {
    case "duplicate": return { ...row, detail: `${number} · ${one.copies.map(({ source }) => sourceName(say)[source]).join(", ")}`, amount: money(one.copies[0]!.gross, one.copies[0]!.currency) };
    case "sums": return { ...row, detail: `${number} · ${say("powinno być", "should be")} ${money(one.parts[0]!.counted)}`, amount: money(one.parts[0]!.stated) };
    case "tax_id": return { ...row, detail: `${number} · ${say("NIP", "Tax no.")} ${one.taxId}`, amount: "" };
    case "missing": return { ...row, detail: `${month(one.month)} · ${say("ostatnia", "the last one")}: ${numberName(say, one.earlier[0]!)}`, amount: money(one.earlier[0]!.gross, one.earlier[0]!.currency), invoice: one.earlier[0]!.invoiceId };
    case "unpaid": return { ...row, detail: `${number} · ${say("termin", "due")} ${day(one.dueOn)}`, amount: money(one.gross) };
  }
}
