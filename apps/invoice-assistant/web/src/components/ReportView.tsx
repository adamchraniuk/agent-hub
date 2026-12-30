import { useLanguage, useSay } from "language/react";
import { type ReactNode, useEffect, useRef } from "react";
import type { Direction, Made, MonthReport } from "../../../shared/types";
import { useActs } from "./acts";
import { Bars } from "./Bars";
import { SaidFindings } from "./SaidFindings";
import { useAnswer } from "./useAnswer";
import type { Host } from "./useHost";
import { WaitingNote } from "./WaitingNote";
import { directionName, formats, numberName } from "./words";

interface Props {
  /** Null as long as no Company or no month is chosen. */
  path: string | null;
  version: number;
  /** Opened without a click here, so the focus stays where it is. */
  quiet: boolean;
  /** Null without the hub: only the hub has Artifacts. */
  host: Host | null;
  children: ReactNode;
}

export function ReportView({ path, version, quiet, host, children }: Props) {
  const say = useSay();
  const language = useLanguage();
  const format = formats(language);
  const acts = useActs();
  const { body: answer, error, waiting, again } = useAnswer<Made<MonthReport>>(path, version);
  const body = path ? answer : undefined;
  const heading = useRef<HTMLHeadingElement>(null);
  const shown = body?.key;
  useEffect(() => { if (shown && !quiet) heading.current?.focus(); }, [shown, quiet]);
  const compare = host?.compare;
  useEffect(() => { if (body) compare?.(body); }, [body, compare]);
  const sideName = (direction: Direction) => (direction === "sales" ? say("Sprzedaż", "Sales") : say("Koszty", "Costs"));
  const report = body?.content;
  const kept = host?.kept && host.kept.kind === body?.kind && host.kept.key === body?.key ? host.kept : null;
  const isKept = !!kept?.version;

  const saving = host && body && (
    kept?.same ? <p className="note calm" role="status">{say(`Zapisany w Artefaktach, wersja ${kept.version}. Dane się od tego czasu nie zmieniły.`, `Saved in Artifacts, version ${kept.version}. The data has not changed since then.`)}</p>
    : (
      <div className={isKept ? "issue" : "note calm"} role="status">
        <p>{isKept
          ? <><b>{say(`Dane są już inne niż w zapisanym raporcie (wersja ${kept!.version}).`, `The data is different now than in the saved report (version ${kept!.version}).`)}</b> {say("Zapisana wersja się nie zmieni. Możesz dodać nową.", "The saved version will not change. You can add a new one.")}</>
          : <>{kept && <b>{say("Ten raport nie jest zapisany.", "This report is not saved.")} </b>}{say("Zapisany zostaje w Artefaktach taki, jaki jest teraz.", "Once saved, it stays in Artifacts as it is now.")}</>}</p>
        <div className="row"><button type="button" className="main" disabled={waiting} onClick={() => host.keep(body)}>{isKept ? say("Zapisz nową wersję", "Save a new version") : say("Zapisz w Artefaktach", "Save in Artifacts")}</button></div>
      </div>
    )
  );

  return (
    <section className="step wide" aria-label={say("Raport miesiąca", "Month report")} aria-busy={waiting}>
      <div className="pad">
        {children}
        {!path && <div><h2>{say("Raport miesiąca", "Month report")}</h2><p>{say("Raport jest dla jednej firmy i jednego miesiąca. Wybierz je wyżej.", "The report is about one company and one month. Choose them above.")}</p></div>}
        {path && error && <p role="alert" className="error">{error} <button type="button" className="s" onClick={again}>{say("Spróbuj ponownie", "Try again")}</button></p>}
        {path && !report && !error && <p className="q">{say("Przygotowuję raport…", "Preparing the report…")}</p>}
        {report && (
          <>
            <div><h2 ref={heading} tabIndex={-1}>{say("Raport miesiąca", "Month report")}: {format.month(report.month)}</h2><p className="q" lang="pl">{report.company}</p></div>
            {saving}
            <div className="figs">
              {report.totals.map(({ direction, gross, net, vat, invoices }) => (
                <div key={direction} role="group" aria-label={sideName(direction)}>
                  <small>{direction === "sales" ? say("Sprzedaż brutto", "Sales, gross") : say("Koszty brutto", "Costs, gross")}, {say("faktury", "invoices")}: {invoices}</small>
                  <b className="num">{format.money(gross)}</b>
                  <small><span className="num">{say("netto", "net")} {format.money(net)}</span>, <span className="num">VAT {format.money(vat)}</span></small>
                </div>
              ))}
            </div>
            <WaitingNote beside="report" waiting={report.waiting} undated={report.undated} />
            <SaidFindings title={report.findings.length ? say("Do wyjaśnienia", "To look into") : say("Nic nie wymaga wyjaśnienia", "Nothing to look into")} findings={report.findings} />
            {report.categories.length > 0 && <section><h3>{say("Koszty brutto według kategorii", "Gross costs by category")}</h3><Bars rows={report.categories.map(({ name, gross }) => ({ name: name[language], amount: gross }))} /></section>}
            {report.rates.length > 0 && (
              <details className="more" open>
                <summary>{say("Sumy według stawki VAT", "Sums by VAT rate")}</summary>
                <table className="lines">
                  <thead><tr><th scope="col">{say("Stawka", "Rate")}</th><th scope="col">{say("Netto", "Net")}</th><th scope="col">VAT</th></tr></thead>
                  <tbody>{report.rates.map(({ direction, name, net, vat }) => <tr key={`${direction} ${name.en}`}><td>{name[language]}<small>{sideName(direction)}</small></td><td className="num">{format.money(net)}</td><td className="num">{format.money(vat)}</td></tr>)}</tbody>
                </table>
              </details>
            )}
            <details className="more" open>
              <summary>{say("Faktury", "Invoices")}: {report.invoices.length}</summary>
              <table className="lines all">
                <thead><tr><th scope="col">{say("Faktura", "Invoice")}</th><th scope="col">{say("Stan", "State")}</th><th scope="col">{say("Brutto", "Gross")}</th></tr></thead>
                <tbody>{report.invoices.map((one) => (
                  <tr key={one.id} className={one.counted ? undefined : "uncounted"}>
                    <td><button type="button" className="txt" onClick={() => acts.open(one.id)}>{numberName(say, one)}</button><small><span lang="pl">{one.partner}</span>{one.partner && one.issuedOn && " · "}{one.issuedOn && format.day(one.issuedOn)}</small></td>
                    <td>{one.about[language]}</td>
                    <td className="num"><span className="amount">{one.gross === null ? "?" : format.money(one.gross, one.currency)}</span><small>{directionName(say)[one.direction]}</small></td>
                  </tr>
                ))}</tbody>
              </table>
            </details>
            {report.uncounted > 0 && <p className="q">{say("Odrzucone albo poza zakresem, więc nie ma ich w sumach", "Rejected or out of scope, so not in the sums")}: {report.uncounted}.</p>}
          </>
        )}
      </div>
    </section>
  );
}
