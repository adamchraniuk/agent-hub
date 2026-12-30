import { useLanguage, useSay } from "language/react";
import { type ReactNode, useCallback, useEffect, useRef } from "react";
import { type Company, type FindingKind, type Invoice, type Party, STOPS_APPROVAL, type Sums } from "../../../shared/types";
import { send } from "./api";
import { DecideButtons } from "./DecideButtons";
import { FindingCard, type Open } from "./FindingCard";
import { useAction } from "./useAction";
import { useAnswer } from "./useAnswer";
import { categoryName, directionName, formats, outOfScopeName, rateName, sourceName, stateName } from "./words";

/** A place in the Invoice to which a Finding points. A new object points again. */
export interface Point {
  kind: FindingKind;
}

interface Props {
  id: string;
  companies: Company[];
  version: number;
  point: Point | null;
  /** Opened without a click here, so the focus stays where it is. */
  quiet: boolean;
  onOpen: Open;
  onClose: () => void;
  onChanged: (said?: string) => void;
}

export function InvoiceView({ id, companies, version, point, quiet, onOpen, onClose, onChanged }: Props) {
  const say = useSay();
  const format = formats(useLanguage());
  const { body: invoice, error, again } = useAnswer<Invoice>(`invoices/${encodeURIComponent(id)}`, version);
  const view = useRef<HTMLElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const paying = useAction();

  const show = useCallback((kind: FindingKind) => {
    const place = view.current?.querySelector<HTMLElement>(`[data-place=${kind}]`);
    place?.scrollIntoView({ block: "center" });
    place?.focus({ preventScroll: true });
    return !!place;
  }, []);
  const shown = invoice && `${invoice.id} ${invoice.state}`;
  useEffect(() => {
    if (shown && !(point && show(point.kind)) && !quiet) heading.current?.focus();
  }, [shown, point, show, quiet]);

  const open = invoice?.findings.filter(({ closed }) => !closed) ?? [];
  const found = <Kind extends FindingKind>(kind: Kind) => open.find((one): one is Extract<typeof one, { kind: Kind }> => one.kind === kind);
  const place = (kind: FindingKind, is: boolean, inside: ReactNode) => (is ? <mark data-place={kind} tabIndex={-1}>{inside}</mark> : inside);

  const side = (which: "seller" | "buyer", name: string, { name: who, taxId, address }: Party) => (
    <div><dt>{name}</dt><dd><b lang="pl">{who}</b><br />{taxId && <>{place("tax_id", open.some((one) => one.kind === "tax_id" && one.side === which), <>{say("NIP", "Tax no.")} {taxId}</>)}<br /></>}<span lang="pl">{address}</span></dd></div>
  );
  const total = (part: keyof Sums) => {
    const wrong = found("sums")?.parts.find((one) => one.part === part);
    return <td>{place("sums", !!wrong, <>{format.money(invoice![part], invoice!.currency)}{wrong && <small>{say("wychodzi", "should be")} {format.money(wrong.counted)}</small>}</>)}</td>;
  };
  const pay = (paid: boolean) => paying.run(async () => { await send(`invoices/${id}/paid`, { paid }); onChanged(); });
  const stopped = !!invoice?.attention.some((kind) => STOPS_APPROVAL.includes(kind));

  return (
    <section ref={view} className="pane view" aria-label={say("Faktura", "Invoice")}>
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
          {invoice.outOfScope.length > 0 && (
            <p className="outside note"><b>{say("Poza zakresem", "Out of scope")}: {invoice.outOfScope.map((why) => outOfScopeName(say)[why]).join(", ")}.</b> {say("Asystent nie sprawdza takiej faktury i nie wlicza jej do sum. Pozycje są w oryginale.", "The assistant does not check such an invoice and does not count it in the sums. Its lines are in the original.")}</p>
          )}
          {invoice.findings.length > 0 && <ul className="findings" aria-label={say("Uwagi do tej faktury", "Findings about this invoice")}>{invoice.findings.map((one) => <FindingCard key={one.id} finding={one} here={invoice.id} onOpen={(to, kind) => (to === invoice.id && kind ? show(kind) : onOpen(to, kind))} onChanged={onChanged} />)}</ul>}
          {invoice.state === "to_check" && (
            <div className="deciding" role="group" aria-label={say("Decyzja", "Decision")}>
              <DecideButtons ids={[invoice.id]} stopped={stopped} onDecided={onChanged} />
              {stopped && <small>{say("Zatwierdzisz po wyjaśnieniu uwag.", "You can approve it after the findings are closed.")}</small>}
            </div>
          )}
          <dl className="facts">
            <div><dt>{say("Firma", "Company")}</dt><dd lang="pl">{companies.find((company) => company.id === invoice.companyId)?.name}</dd></div>
            {invoice.category && <div><dt>{say("Kategoria kosztu", "Category of cost")}</dt><dd data-testid="category">{categoryName(say)[invoice.category]}</dd></div>}
            <div><dt>{say("Źródło", "Source")}</dt><dd data-testid="source">{place("duplicate", !!found("duplicate"), sourceName(say)[invoice.source])}</dd></div>
            {invoice.original && <div><dt>{say("Oryginał", "Original")}</dt><dd><a href={`/api/invoices/${invoice.id}/original`} download={invoice.original}>{invoice.original}</a></dd></div>}
            <div><dt>{say("Wystawiona", "Issued")}</dt><dd>{format.day(invoice.issuedOn)}</dd></div>
            <div><dt>{say("Sprzedaż", "Sold")}</dt><dd>{format.day(invoice.soldOn)}</dd></div>
            <div><dt>{say("Termin płatności", "Payment due")}</dt><dd>{place("unpaid", !!found("unpaid"), invoice.dueOn ? format.day(invoice.dueOn) : say("nie podano", "not given"))}</dd></div>
            {invoice.direction === "cost" && (
              <div>
                <dt>{say("Zapłacona", "Paid")}</dt>
                <dd data-testid="paid">
                  {invoice.paidOn ? format.day(invoice.paidOn) : say("brak informacji", "not known")}
                  {invoice.state !== "rejected" && <> <button type="button" className="small" disabled={paying.busy} onClick={() => pay(!invoice.paidOn)}>{invoice.paidOn ? say("Cofnij", "Undo") : say("Oznacz jako zapłaconą", "Mark as paid")}</button></>}
                </dd>
              </div>
            )}
          </dl>
          {paying.error && <p role="alert" className="problem">{paying.error}</p>}
          <dl className="sides">
            {side("seller", say("Sprzedawca", "Seller"), invoice.seller)}
            {side("buyer", say("Nabywca", "Buyer"), invoice.buyer)}
          </dl>
          <table>
            <thead><tr><th>{invoice.lines.length ? say("Pozycja", "Item") : ""}</th><th>{say("Netto", "Net")}</th><th>VAT</th><th>{say("Brutto", "Gross")}</th></tr></thead>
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
            <tfoot><tr data-testid="total"><th scope="row">{say("Razem", "Total")}</th>{total("net")}{total("vat")}{total("gross")}</tr></tfoot>
          </table>
        </>
      )}
    </section>
  );
}
