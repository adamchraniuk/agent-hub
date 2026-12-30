import { type Language, localeOf } from "language";
import { formatsIn } from "../../../shared/formats";
import type { Finding, FindingKind, SumsFinding } from "../../../shared/types";
import { findingName } from "../../../shared/words";

export * from "../../../shared/words";

export const formats = (language: Language) => formatsIn(localeOf(language));

type Say = (pl: string, en: string) => string;
/** A kind that this screen does not know yet still has a name. */
export const findingTitle = (say: Say, kind: FindingKind): string => findingName(say)[kind] ?? say("Uwaga", "Finding");

/** From which other values of the Invoice the counted amount comes. */
export function countedFrom(say: Say, { part, line }: SumsFinding["parts"][number]): string {
  if (line) return part !== "net" ? say("Z jej kwoty netto i stawki", "From its net amount and rate")
    : line.discount ? say("Z jej ilości, ceny i rabatu", "From its quantity, price and discount") : say("Z jej ilości i ceny", "From its quantity and price");
  if (part === "gross") return say("Netto i VAT razem", "Net and VAT together");
  return part === "net" ? say("Netto z pozycji", "Net from the lines") : say("VAT z pozycji", "VAT from the lines");
}

/** One line about a Finding, for a list. */
export function findingLine(say: Say, language: Language, one: Finding): string {
  const { money, month, day } = formats(language);
  switch (one.kind) {
    case "duplicate": return say("ta sama faktura jest w biurze więcej niż raz", "the same invoice is in the office more than once");
    case "sums": {
      const { part, stated, counted, line } = one.parts[0]!;
      const name = { net: say("netto", "net"), vat: "VAT", gross: say("brutto", "gross") }[part];
      const others = one.parts.length - 1;
      return `${name}${line ? ` ${say("w pozycji", "of line")} ${line.at}` : ""} ${money(stated)}, ${say("a wychodzi", "but it comes to")} ${money(counted)}${others ? `. ${say("Inne różnice", "Other differences")}: ${others}` : ""}`;
    }
    case "tax_id": return `${say("błędny NIP", "wrong tax no.")} ${one.taxId}`;
    case "missing": return `${say("nie ma faktury za", "no invoice for")} ${month(one.month)}`;
    case "unpaid": return `${say("termin minął", "was due")} ${day(one.dueOn)}`;
    default: return findingTitle(say, (one as Finding).kind).toLowerCase();
  }
}

export function casesName(say: Say, count: number): string {
  const [last, two] = [count % 10, count % 100];
  const pl = count === 1 ? "sprawa" : last >= 2 && last <= 4 && (two < 12 || two > 14) ? "sprawy" : "spraw";
  return `${count} ${say(pl, count === 1 ? "matter" : "matters")}`;
}
