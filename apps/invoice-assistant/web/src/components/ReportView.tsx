import { useLanguage, useSay } from "language/react";
import { useEffect, useRef } from "react";
import type { Direction, Made, MonthReport } from "../../../shared/types";
import type { Open } from "./FindingCard";
import { useAnswer } from "./useAnswer";
import { directionName, formats, numberName } from "./words";

interface Props {
  path: string;
  version: number;
  /** Opened without a click here, so the focus stays where it is. */
  quiet: boolean;
  onOpen: Open;
  /** Null without the hub: only the hub has Artifacts. */
  onKeep: ((made: Made) => void) | null;
  onClose: () => void;
}

/** The report of a Company and a month, with the numbers of now. */
export function ReportView({ path, version, quiet, onOpen, onKeep, onClose }: Props) {
  const say = useSay();
  const language = useLanguage();
  const format = formats(language);
  const { body, error, waiting, again } = useAnswer<Made<MonthReport>>(path, version);
  const heading = useRef<HTMLHeadingElement>(null);
  const shown = body?.key;
  useEffect(() => { if (shown && !quiet) heading.current?.focus(); }, [shown, quiet]);
  const sideName = (direction: Direction) => (direction === "sales" ? say("Sprzedaż", "Sales") : say("Koszty", "Costs"));
  const report = body?.content;

  return (
    <section className="pane list report" aria-label={say("Raport miesiąca", "Month report")} aria-busy={waiting}>
      <div className="report-tools">
        <button type="button" onClick={onClose}>{say("Wróć do listy", "Back to the list")}</button>
        {onKeep && body && <button type="button" className="primary" disabled={waiting} onClick={() => onKeep(body)}>{say("Zapisz w Artefaktach", "Save in Artifacts")}</button>}
      </div>
      {error && <p role="alert" className="problem">{error} <button type="button" onClick={again}>{say("Spróbuj ponownie", "Try again")}</button></p>}
      {!report && !error && <p className="quiet">{say("Przygotowuję raport…", "Preparing the report…")}</p>}
      {report && (
        <>
          <h2 ref={heading} tabIndex={-1}><span lang="pl">{report.company}</span> · {format.month(report.month)}</h2>
          <div className="sums">
            {report.totals.map(({ direction, gross, net, vat, invoices }) => (
              <div key={direction} className={`sum ${direction}`} role="group" aria-label={sideName(direction)}>
                <h3>{sideName(direction)}</h3>
                <strong>{format.money(gross)}</strong>
                <small><span>{say("netto", "net")} {format.money(net)}</span> <span>VAT {format.money(vat)}</span> <span>{say("liczba faktur", "invoices")}: {invoices}</span></small>
              </div>
            ))}
          </div>
          {report.unread > 0 && <p className="unread note">{say("Sumy mogą być za małe. Faktury z wartościami, których model nie odczytał", "The sums may be too low. Invoices with values that the model could not read")}: {report.unread}.</p>}

          <section className={report.findings.length ? "attention" : "attention none"} aria-label={say("Do wyjaśnienia", "To look into")}>
            <h3>{report.findings.length ? <>{say("Do wyjaśnienia", "To look into")} <span className="count">{report.findings.length}</span></> : say("Nic nie wymaga wyjaśnienia", "Nothing to look into")}</h3>
            {report.findings.length > 0 && (
              <ul className="points">{report.findings.map(({ partner, said, invoice }, at) => (
                <li key={at}>
                  <span className="flag attention">{said[language].tag}</span>
                  <span className="what">{invoice ? <button type="button" className="link" lang="pl" onClick={() => onOpen(invoice)}>{partner}</button> : <b lang="pl">{partner}</b>}<small>{said[language].detail}</small></span>
                  <b className="number">{said[language].amount}</b>
                </li>
              ))}</ul>
            )}
          </section>

          <div className="tables">
            {report.categories.length > 0 && (
              <table>
                <caption>{say("Koszty według kategorii", "Costs by category")}</caption>
                <thead><tr><th scope="col">{say("Kategoria", "Category")}</th><th scope="col">{say("Netto", "Net")}</th><th scope="col">{say("Brutto", "Gross")}</th></tr></thead>
                <tbody>{report.categories.map(({ name, invoices, net, gross }) => <tr key={name.en}><td>{name[language]}<small>{say("liczba faktur", "invoices")}: {invoices}</small></td><td>{format.money(net)}</td><td>{format.money(gross)}</td></tr>)}</tbody>
              </table>
            )}
            {report.rates.length > 0 && (
              <table>
                <caption>{say("Sumy według stawki VAT", "Sums by VAT rate")}</caption>
                <thead><tr><th scope="col">{say("Stawka", "Rate")}</th><th scope="col">{say("Netto", "Net")}</th><th scope="col">VAT</th></tr></thead>
                <tbody>{report.rates.map(({ direction, name, net, vat }) => <tr key={`${direction} ${name.en}`}><td>{name[language]}<small>{sideName(direction)}</small></td><td>{format.money(net)}</td><td>{format.money(vat)}</td></tr>)}</tbody>
              </table>
            )}
          </div>

          <table className="all">
            <caption>{say("Faktury", "Invoices")}</caption>
            <thead><tr><th scope="col">{say("Faktura", "Invoice")}</th><th scope="col">{say("Stan", "State")}</th><th scope="col">{say("Brutto", "Gross")}</th></tr></thead>
            <tbody>{report.invoices.map((one) => (
              <tr key={one.id} className={one.counted ? undefined : "uncounted"}>
                <td><button type="button" className="link" onClick={() => onOpen(one.id)}>{numberName(say, one)}</button><small><span lang="pl">{one.partner}</span>{one.issuedOn && ` · ${format.day(one.issuedOn)}`}</small></td>
                <td>{one.about[language]}</td>
                <td><span className="amount">{one.gross === null ? "?" : format.money(one.gross, one.currency)}</span><small>{directionName(say)[one.direction]}</small></td>
              </tr>
            ))}</tbody>
          </table>
          {report.uncounted > 0 && <p className="quiet">{say("Szare faktury są odrzucone albo poza zakresem i nie wchodzą do sum", "Grey invoices are rejected or out of scope, and they are not in the sums")}: {report.uncounted}.</p>}
        </>
      )}
    </section>
  );
}
