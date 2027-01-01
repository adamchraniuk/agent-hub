import { inSpoken, localeOf, say, spoken } from "language";
import type { ReactNode } from "react";
import type { InvoicesView, MonthReportData } from "@/lib/contract";
import { TrailLink } from "./TrailLink";

const locale = () => localeOf(spoken());
export const money = (grosze: number, currency = "PLN") => (grosze / 100).toLocaleString(locale(), { style: "currency", currency });
export const monthName = (month: string) => new Date(`${month}-01T00:00:00Z`).toLocaleDateString(locale(), { month: "long", year: "numeric", timeZone: "UTC" });
export const dayName = (day: string) => new Date(`${day}T00:00:00Z`).toLocaleDateString(locale(), { dateStyle: "medium", timeZone: "UTC" });
const sideName = (direction: "sales" | "cost") => (direction === "sales" ? say("Sprzedaż", "Sales") : say("Koszty", "Costs"));
export const reportTitle = ({ company, month }: MonthReportData) => `${company} · ${monthName(month)}`;

interface Props {
  data: MonthReportData;
  /** In the chat, where the card is short and its Invoices open in the window. A saved version has no links: the Invoices may have changed or gone. */
  chat?: { onShow: (view: InvoicesView) => void };
}

export function MonthReportCard({ data, chat }: Props) {
  const { totals, categories, rates, findings, invoices, waiting, undated, uncounted, view } = data;
  const link = (invoice: string | undefined, name: string) => (chat && invoice ? <button type="button" className="txt" onClick={() => chat.onShow({ ...view, invoice })}>{name}</button> : <strong>{name}</strong>);
  const part = (title: string, content: ReactNode) => (chat ? <details><summary>{title}</summary>{content}</details> : <section aria-label={title}><h3>{title}</h3>{content}</section>);
  return (
    <section className={`card month-report ${findings.length || waiting ? "warn" : "good"}`} aria-label={say(`Raport: ${reportTitle(data)}`, `Report: ${reportTitle(data)}`)}>
      <header><span className="card-title">{reportTitle(data)}</span><span className="card-label">{say("Raport miesiąca", "Month report")}</span></header>
      <dl className="totals">{totals.map(({ direction, net, vat, gross, invoices: count }) => (
        <div key={direction}><dt>{sideName(direction)}</dt><dd><strong>{money(gross)}</strong><small>{say("netto", "net")} {money(net)}</small><small>VAT {money(vat)}</small><small>{say("liczba faktur", "invoices")}: {count}</small></dd></div>
      ))}</dl>
      {waiting > 0 && <p className="note">{say("Czekają na uzupełnienie przez człowieka i nie ma ich w sumach", "Waiting for a person to fill in their values, and not in the sums")}: {waiting}.{undated > 0 && ` ${say("W tym bez odczytanej daty", "Of these without a read date")}: ${undated}. ${say("Mogą być z tego miesiąca albo z innego.", "They may be of this month or of another.")}`}</p>}
      <section aria-label={say("Do wyjaśnienia", "To look into")}>
        <h3>{findings.length ? `${say("Do wyjaśnienia", "To look into")}: ${findings.length}` : say("Nic nie wymaga wyjaśnienia", "Nothing to look into")}</h3>
        {findings.length > 0 && <ul className="lines">{findings.map(({ said, invoice }, at) => {
          const { title, tag, detail, amount } = inSpoken(said);
          return <li key={at}><span><span className="tag later">{tag}</span>{link(invoice, title)}<small>{detail}</small></span><span className="money">{amount}</span></li>;
        })}</ul>}
      </section>
      {categories.length > 0 && part(say("Koszty według kategorii", "Costs by category"), (
        <ul className="lines">{categories.map(({ name, invoices: count, net, gross }) => <li key={name.en}><span><strong>{inSpoken(name)}</strong><small>{say("liczba faktur", "invoices")}: {count} · {say("netto", "net")} {money(net)}</small></span><span className="money">{money(gross)}</span></li>)}</ul>
      ))}
      {rates.length > 0 && part(say("Sumy według stawki VAT", "Sums by VAT rate"), (
        <table>
          <thead><tr><th scope="col">{say("Stawka", "Rate")}</th><th scope="col">{say("Netto", "Net")}</th><th scope="col">VAT</th></tr></thead>
          <tbody>{rates.map(({ direction, name, net, vat }) => <tr key={`${direction} ${name.en}`}><td>{inSpoken(name)}<small>{sideName(direction)}</small></td><td>{money(net)}</td><td>{money(vat)}</td></tr>)}</tbody>
        </table>
      ))}
      {invoices.length > 0 && part(`${say("Faktury", "Invoices")}: ${invoices.length}`, (
        <ul className="lines">{invoices.map(({ id, number, partner, direction, issuedOn, gross, currency, counted, about }) => (
          <li key={id} className={counted ? undefined : "uncounted"}><span>{link(id, number || say("bez numeru", "no number"))}<small>{[partner, issuedOn && dayName(issuedOn)].filter(Boolean).join(" · ")}</small><small>{inSpoken(about)}</small><TrailLink className="to-trail" kind="invoice" id={id} of={number || partner} /></span><span className="money">{gross === null ? "?" : money(gross, currency)}<small>{sideName(direction)}</small></span></li>
        ))}</ul>
      ))}
      {uncounted > 0 && <p className="quiet">{say("Faktury odrzucone albo poza zakresem, których nie ma w sumach", "Rejected invoices and those out of scope, which are not in the sums")}: {uncounted}.</p>}
      {chat && <div className="actions"><button type="button" className="main" onClick={() => chat.onShow(view)}>{say("Otwórz faktury", "Open the invoices")}</button></div>}
    </section>
  );
}
