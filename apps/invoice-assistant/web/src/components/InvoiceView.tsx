import { useLanguage, useSay } from "language/react";
import { useEffect, useRef } from "react";
import type { Company, Invoice, Party } from "../../../shared/types";
import { useAnswer } from "./useAnswer";
import { directionName, formats, rateName, sourceName, stateName } from "./words";

export function InvoiceView({ id, companies, onClose }: { id: string; companies: Company[]; onClose: () => void }) {
  const say = useSay();
  const format = formats(useLanguage());
  const { body: invoice, error, again } = useAnswer<Invoice>(`invoices/${encodeURIComponent(id)}`);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), [invoice]);

  const side = (name: string, { name: who, taxId, address }: Party) => (
    <div><dt>{name}</dt><dd><b lang="pl">{who}</b><br />{taxId && <>{say("NIP", "Tax no.")} {taxId}<br /></>}<span lang="pl">{address}</span></dd></div>
  );
  return (
    <section className="pane view" aria-label={say("Faktura", "Invoice")}>
      <button type="button" className="close" onClick={onClose}>{say("Wróć do listy", "Back to the list")}</button>
      {error && <p role="alert" className="problem">{error} <button type="button" onClick={again}>{say("Spróbuj ponownie", "Try again")}</button></p>}
      {!invoice && !error && <p className="quiet">{say("Wczytuję fakturę…", "Loading the invoice…")}</p>}
      {invoice && (
        <>
          <h2 ref={heading} tabIndex={-1}>{invoice.number}</h2>
          <p className="flags">
            <span className={`flag ${invoice.state}`}>{stateName(say)[invoice.state]}</span>
            <span className={`flag ${invoice.direction}`}>{directionName(say)[invoice.direction]}</span>
          </p>
          <dl className="facts">
            <div><dt>{say("Firma", "Company")}</dt><dd lang="pl">{companies.find((company) => company.id === invoice.companyId)?.name}</dd></div>
            <div><dt>{say("Źródło", "Source")}</dt><dd data-testid="source">{sourceName(say)[invoice.source]}</dd></div>
            {invoice.original && <div><dt>{say("Oryginał", "Original")}</dt><dd><a href={`/api/invoices/${invoice.id}/original`} download={invoice.original}>{invoice.original}</a></dd></div>}
            <div><dt>{say("Wystawiona", "Issued")}</dt><dd>{format.day(invoice.issuedOn)}</dd></div>
            <div><dt>{say("Sprzedaż", "Sold")}</dt><dd>{format.day(invoice.soldOn)}</dd></div>
            <div><dt>{say("Termin płatności", "Payment due")}</dt><dd>{invoice.dueOn ? format.day(invoice.dueOn) : say("nie podano", "not given")}</dd></div>
          </dl>
          <dl className="sides">
            {side(say("Sprzedawca", "Seller"), invoice.seller)}
            {side(say("Nabywca", "Buyer"), invoice.buyer)}
          </dl>
          <table>
            <thead><tr><th>{say("Pozycja", "Item")}</th><th>{say("Netto", "Net")}</th><th>VAT</th><th>{say("Brutto", "Gross")}</th></tr></thead>
            <tbody>
              {invoice.lines.map((line, at) => (
                <tr key={at}>
                  <td><span lang="pl">{line.name}</span><small>{format.amount(line.quantity)} <span lang="pl">{line.unit}</span> × {format.price(line.unitPrice)}</small></td>
                  <td>{format.money(line.net)}</td>
                  <td>{format.money(line.vat)}<small>{rateName(say, line.vatRate)}</small></td>
                  <td>{format.money(line.gross)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot><tr data-testid="total"><th scope="row">{say("Razem", "Total")}</th><td>{format.money(invoice.net)}</td><td>{format.money(invoice.vat)}</td><td>{format.money(invoice.gross)}</td></tr></tfoot>
          </table>
        </>
      )}
    </section>
  );
}
