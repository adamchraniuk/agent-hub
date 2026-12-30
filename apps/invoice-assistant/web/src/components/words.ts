import { type Language, localeOf } from "language";
import { formatsIn } from "../../../shared/formats";
import type { Finding, FindingKind } from "../../../shared/types";
import { findingName } from "../../../shared/words";

export * from "../../../shared/words";

export const formats = (language: Language) => formatsIn(localeOf(language));

type Say = (pl: string, en: string) => string;
/** A kind that this screen does not know yet still has a name. */
export const findingTitle = (say: Say, kind: FindingKind): string => findingName(say)[kind] ?? say("Uwaga", "Finding");

/** One line about a Finding, for a list. */
export function findingLine(say: Say, language: Language, one: Finding): string {
  const { money, month, day } = formats(language);
  switch (one.kind) {
    case "duplicate": return say("ta sama faktura jest w biurze więcej niż raz", "the same invoice is in the office more than once");
    case "sums": {
      const { part, stated, counted } = one.parts[0]!;
      const name = { net: say("netto", "net"), vat: "VAT", gross: say("brutto", "gross") }[part];
      return `${name} ${money(stated)}, ${say("a wychodzi", "but it comes to")} ${money(counted)}`;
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
