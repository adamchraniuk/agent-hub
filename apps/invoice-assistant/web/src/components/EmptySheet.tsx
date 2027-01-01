import { useLanguage, useSay } from "language/react";
import type { MissingFinding } from "../../../shared/types";
import { useActs } from "./acts";
import { FindingCard } from "./FindingCard";
import type { Letter } from "./useLetters";
import { formats, numberName } from "./words";

/** Stands for an Invoice that did not come, beside the last one that did. */
export function EmptySheet({ finding, company, letter }: { finding: MissingFinding; company: string | undefined; letter?: Letter }) {
  const say = useSay();
  const format = formats(useLanguage());
  const acts = useActs();
  const [last] = finding.earlier;
  return (
    <div className="sheet empty">
      <div className="doc invoice absent">
        <div className="title"><p>{say("Faktura", "Invoice")}</p><p className="number">{say("brak", "none")}</p></div>
        <dl className="dates"><div><dt>{say("Miesiąc", "Month")}</dt><dd>{format.month(finding.month)}</dd></div></dl>
        <dl className="parties">
          <div><dt>{say("Sprzedawca", "Seller")}</dt><dd><b lang="pl">{finding.partner}</b></dd></div>
          <div><dt>{say("Nabywca", "Buyer")}</dt><dd><b lang="pl">{company}</b></dd></div>
        </dl>
        <FindingCard finding={finding} letter={letter} />
      </div>
      {last && (
        <section className="doc invoice" aria-label={say("Ostatnia, która przyszła", "The last one that came")}>
          <p>{say("Ostatnia, która przyszła", "The last one that came")}</p>
          <p className="number">{numberName(say, last)}</p>
          <dl className="dates">
            <div><dt>{say("Wystawiona", "Issued")}</dt><dd>{format.day(last.issuedOn)}</dd></div>
            <div><dt>{say("Brutto", "Gross")}</dt><dd className="num">{format.money(last.gross, last.currency)}</dd></div>
          </dl>
          <button type="button" onClick={() => acts.open(last.invoiceId)}>{say("Pokaż ostatnią", "Show the last one")}</button>
        </section>
      )}
    </div>
  );
}
