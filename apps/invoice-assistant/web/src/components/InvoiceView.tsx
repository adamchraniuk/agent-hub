import { useLanguage, useSay } from "language/react";
import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { type Company, type FindingKind, type Invoice, type Party, STOPS_APPROVAL, type Sums, type Unsure } from "../../../shared/types";
import { send } from "./api";
import { CorrectForm } from "./CorrectForm";
import { DecideButtons } from "./DecideButtons";
import { FindingCard, type Open } from "./FindingCard";
import { OriginalPages } from "./OriginalPages";
import { useAction } from "./useAction";
import { useAnswer } from "./useAnswer";
import { categoryName, directionName, formats, numberName, outOfScopeName, rateName, sourceName, stateName, unsureName } from "./words";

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
  /** What stands under it on a narrow screen. */
  from: "list" | "report" | "message";
  onOpen: Open;
  onClose: () => void;
  onChanged: (said?: string) => void;
}

export function InvoiceView({ id, companies, version, point, quiet, from, onOpen, onClose, onChanged }: Props) {
  const say = useSay();
  const format = formats(useLanguage());
  const { body: invoice, error, again } = useAnswer<Invoice>(`invoices/${encodeURIComponent(id)}`, version);
  const view = useRef<HTMLElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const paying = useAction();
  const [correcting, setCorrecting] = useState(false);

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

  const unread = (name: Unsure) => !!invoice?.unsure.includes(name);
  const read = (name: Unsure, value: ReactNode) => (unread(name) ? <mark>{say("nie odczytano", "not read")}</mark> : value);

  const side = (which: "seller" | "buyer", name: string, { name: who, taxId, address }: Party) => (
    <div><dt>{name}</dt><dd><b lang="pl">{read(which, who)}</b><br />{(taxId || unread(`${which}TaxId`)) && <>{place("tax_id", open.some((one) => one.kind === "tax_id" && one.side === which), <>{say("NIP", "Tax no.")} {taxId || read(`${which}TaxId`, "")}</>)}{taxId && unread(`${which}TaxId`) && <> <mark>{say("sprawdź", "check")}</mark></>}<br /></>}<span lang="pl">{address}</span></dd></div>
  );
  const total = (part: keyof Sums) => {
    const wrong = found("sums")?.parts.find((one) => one.part === part && !one.line);
    return <td>{unread(part) ? read(part, "") : place("sums", !!wrong, <>{format.money(invoice![part], invoice!.currency)}{wrong && <small>{say("wychodzi", "should be")} {format.money(wrong.counted)}</small>}</>)}</td>;
  };
  const ofLine = (part: "net" | "vat", amount: number, at: number) => {
    const wrong = found("sums")?.parts.find((one) => one.part === part && one.line?.at === at + 1);
    return place("sums", !!wrong, <>{format.money(amount)}{wrong && <small>{say("wychodzi", "should be")} {format.money(wrong.counted)}</small>}</>);
  };
  const pay = (paid: boolean) => paying.run(async () => { await send(`invoices/${id}/paid`, { paid }); onChanged(); });
  const finish = () => { setCorrecting(false); heading.current?.focus(); };
  const editing = correcting && invoice?.state === "to_check";
  const stopped = !!invoice?.unsure.length || !!invoice?.attention.some((kind) => STOPS_APPROVAL.includes(kind));

  return (
    <section ref={view} className={["pane view", invoice?.pages ? "paged" : "", editing ? "editing" : ""].join(" ").trim()} aria-label={say("Faktura", "Invoice")}>
      <button type="button" className="close" onClick={onClose}>{from === "report" ? say("Wróć do raportu", "Back to the report") : from === "message" ? say("Wróć do wiadomości", "Back to the message") : say("Wróć do listy", "Back to the list")}</button>
      {error && <p role="alert" className="problem">{error} <button type="button" onClick={again}>{say("Spróbuj ponownie", "Try again")}</button></p>}
      {!invoice && !error && <p className="quiet">{say("Wczytuję fakturę…", "Loading the invoice…")}</p>}
      {invoice && (
        <>
          <h2 ref={heading} tabIndex={-1}>{numberName(say, invoice)}</h2>
          <p className="flags">
            <span className={`flag ${invoice.state}`}>{stateName(say)[invoice.state]}</span>
            <span className={`flag ${invoice.direction}`}>{directionName(say)[invoice.direction]}</span>
            {invoice.byModel && <span className="flag model">{invoice.corrected ? say("Odczytał model, poprawił człowiek", "Read by a model, corrected by a person") : say("Odczytał model", "Read by a model")}</span>}
          </p>
          <div className="sheet">
            {invoice.pages > 0 && <OriginalPages invoice={invoice} />}
            <div className="values-of">
              {invoice.byModel && invoice.state === "to_check" && !editing && (
                <div className="model note">
                  <p><b>{invoice.corrected ? say("Wartości zapisał człowiek.", "A person saved the values.") : say("Wartości odczytał model.", "A model read the values.")}</b> {say("Porównaj je z oryginałem, zanim zatwierdzisz.", "Compare them with the original before you approve.")}</p>
                  {invoice.unsure.length > 0 && <p>{say("Do uzupełnienia lub sprawdzenia", "To fill in or check")}: {invoice.unsure.map((name) => unsureName(say)[name]).join(", ")}.</p>}
                  <button type="button" onClick={() => setCorrecting(true)}>{say("Popraw wartości", "Correct the values")}</button>
                </div>
              )}
              {editing ? <CorrectForm invoice={invoice} onCancel={finish} onSaved={() => { finish(); onChanged(say("Wartości zapisane, uwagi policzone od nowa.", "The values are saved, and the findings are counted again.")); }} /> : <>
                {invoice.outOfScope.length > 0 && (
                  <p className="outside note"><b>{say("Poza zakresem", "Out of scope")}: {invoice.outOfScope.map((why) => outOfScopeName(say)[why]).join(", ")}.</b> {say("Asystent nie sprawdza takiej faktury i nie wlicza jej do sum. Pozycje są w oryginale.", "The assistant does not check such an invoice and does not count it in the sums. Its lines are in the original.")}</p>
                )}
                {invoice.findings.length > 0 && <ul className="findings" aria-label={say("Uwagi do tej faktury", "Findings about this invoice")}>{invoice.findings.map((one) => <FindingCard key={one.id} finding={one} here={invoice.id} onOpen={(to, kind) => (to === invoice.id && kind ? show(kind) : onOpen(to, kind))} onChanged={onChanged} />)}</ul>}
                {invoice.state === "to_check" && (
                  <div className="deciding" role="group" aria-label={say("Decyzja", "Decision")}>
                    <DecideButtons ids={[invoice.id]} stopped={stopped} onDecided={onChanged} />
                    {stopped && <small>{invoice.unsure.length > 0 ? say("Zatwierdzisz po uzupełnieniu wartości.", "You can approve it after the values are filled in.") : say("Zatwierdzisz po wyjaśnieniu uwag.", "You can approve it after the findings are closed.")}</small>}
                  </div>
                )}
                <dl className="facts">
                  <div><dt>{say("Firma", "Company")}</dt><dd lang="pl">{companies.find((company) => company.id === invoice.companyId)?.name}</dd></div>
                  {invoice.category && <div><dt>{say("Kategoria kosztu", "Category of cost")}</dt><dd data-testid="category">{categoryName(say)[invoice.category]}</dd></div>}
                  <div><dt>{say("Źródło", "Source")}</dt><dd data-testid="source">{place("duplicate", !!found("duplicate"), sourceName(say)[invoice.source])}</dd></div>
                  {invoice.original && !invoice.pages && <div><dt>{say("Oryginał", "Original")}</dt><dd><a href={`/api/invoices/${invoice.id}/original`} download={invoice.original}>{invoice.original}</a></dd></div>}
                  <div><dt>{say("Wystawiona", "Issued")}</dt><dd>{read("issuedOn", format.day(invoice.issuedOn))}</dd></div>
                  <div><dt>{say("Sprzedaż", "Sold")}</dt><dd data-testid="sold">{read("soldOn", invoice.soldOn ? format.day(invoice.soldOn) : <>{read("issuedOn", format.day(invoice.issuedOn))}<small>{say("Daty sprzedaży nie podano, przyjęto datę wystawienia.", "No date of sale is given, so the date of issue is taken.")}</small></>)}</dd></div>
                  <div><dt>{say("Termin płatności", "Payment due")}</dt><dd data-testid="due">{read("dueOn", place("unpaid", !!found("unpaid"), invoice.dueOn ? format.day(invoice.dueOn) : say("nie podano daty", "no date given")))}</dd></div>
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
                        <td><span lang="pl">{line.name}</span><small>{line.quantity ? format.amount(line.quantity) : read("lines", 0)} <span lang="pl">{line.unit}</span> × {format.price(line.unitPrice)}</small></td>
                        <td>{ofLine("net", line.net, at)}</td>
                        <td>{ofLine("vat", line.vat, at)}<small>{rateName(say, line.vatRate)}</small></td>
                        <td>{format.money(line.gross)}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot><tr data-testid="total"><th scope="row">{say("Razem", "Total")}</th>{total("net")}{total("vat")}{total("gross")}</tr></tfoot>
                </table>
                {invoice.texts.length > 0 && !invoice.pages && (
                  <section className="texts" aria-label={say("Treść dokumentu", "Text of the document")}>
                    <h3>{say("Treść dokumentu", "Text of the document")}</h3>
                    {invoice.texts.map((text, at) => <p key={at} lang="pl">{text}</p>)}
                  </section>
                )}
              </>}
            </div>
          </div>
        </>
      )}
    </section>
  );
}
