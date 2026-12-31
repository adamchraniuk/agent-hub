import { useLanguage, useSay } from "language/react";
import { type ReactNode, type RefObject, useState } from "react";
import type { Company, FindingKind, Invoice, Party, Sums, Unsure } from "../../../shared/types";
import { useActs } from "./acts";
import { CorrectForm } from "./CorrectForm";
import { FindingCard } from "./FindingCard";
import { History } from "./History";
import { OriginalPages } from "./OriginalPages";
import type { Letter } from "./useLetters";
import { categoryName, formats, outOfScopeName, rateName, sourceName, unsureName } from "./words";

/** Brings the place in the Invoice to which a Finding points into view. */
export function pointAt(root: HTMLElement | null, kind: FindingKind): boolean {
  const place = root?.querySelector<HTMLElement>(`[data-place=${CSS.escape(kind)}]`);
  place?.scrollIntoView({ block: "center" });
  place?.focus({ preventScroll: true });
  return !!place;
}

interface Props {
  invoice: Invoice;
  companies: Company[];
  /** Around the whole view. */
  view: RefObject<HTMLElement | null>;
  editing: boolean;
  onEdit: (editing: boolean) => void;
  /** In the queue, where this Invoice is the only matter. */
  large?: boolean;
  letter?: Letter;
}

/** All of an Invoice between its heading and the decision, the same on the desk and in the queue. */
export function InvoiceBody({ invoice, companies, view, editing, onEdit, large = false, letter }: Props) {
  const say = useSay();
  const format = formats(useLanguage());
  const acts = useActs();
  const [beside, setBeside] = useState(invoice.byModel);
  const point = (kind: FindingKind) => void pointAt(view.current, kind);
  const mayCorrect = invoice.byModel && invoice.state === "to_check";

  const open = invoice.findings.filter(({ closed }) => !closed);
  const found = <Kind extends FindingKind>(kind: Kind) => open.find((one): one is Extract<typeof one, { kind: Kind }> => one.kind === kind);
  const place = (kind: FindingKind, is: boolean, inside: ReactNode) => (is ? <mark data-place={kind} tabIndex={-1}>{inside}</mark> : inside);
  const unread = (name: Unsure) => invoice.unsure.includes(name);
  const read = (name: Unsure, value: ReactNode) => (unread(name) ? <mark>{say("nie odczytano", "not read")}</mark> : value);

  const side = (which: "seller" | "buyer", name: string, { name: who, taxId, address }: Party) => (
    <div><dt>{name}</dt><dd><b lang="pl">{read(which, who)}</b>{(taxId || unread(`${which}TaxId`)) && <>{place("tax_id", open.some((one) => one.kind === "tax_id" && one.side === which), <>{say("NIP", "Tax no.")} {taxId || read(`${which}TaxId`, "")}</>)}{taxId && unread(`${which}TaxId`) && <> <mark>{say("sprawdź", "check")}</mark></>}<br /></>}<span lang="pl">{address}</span></dd></div>
  );
  /** `at` is the number of a line, counted from 1. Without it the whole Invoice is meant. */
  const wrongIn = (part: keyof Sums, at?: number) => found("sums")?.parts.find((one) => one.part === part && one.line?.at === at);
  const total = (part: keyof Sums) => {
    const wrong = wrongIn(part);
    return <td className="num">{unread(part) ? read(part, "") : place("sums", !!wrong, <>{format.money(invoice[part], invoice.currency)}{wrong && <small>{say("wychodzi", "comes to")} {format.money(wrong.counted)}</small>}</>)}</td>;
  };
  const ofLine = (part: keyof Sums, value: number, at: number) => {
    const wrong = wrongIn(part, at);
    return place("sums", !!wrong, <>{format.money(value)}{wrong && <small>{say("wychodzi", "comes to")} {format.money(wrong.counted)}</small>}</>);
  };
  const finish = () => { onEdit(false); view.current?.querySelector<HTMLElement>("h2")?.focus(); };

  const values = editing && mayCorrect ? (
    <CorrectForm invoice={invoice} onCancel={finish} onSaved={() => { finish(); acts.tell({ text: say("Wartości zapisane, uwagi policzone od nowa.", "The values are saved, and the findings are counted again.") }); acts.refresh(); }} />
  ) : (
    <div className="values">
      {invoice.outOfScope.length > 0 && <p className="note"><b>{say("Poza zakresem", "Out of scope")}: {invoice.outOfScope.map((why) => outOfScopeName(say)[why]).join(", ")}.</b> {say("Asystent nie sprawdza takiej faktury i nie wlicza jej do sum. Pozycje są w oryginale.", "The assistant does not check such an invoice and does not count it in the sums. Its lines are in the original.")}</p>}
      <dl className="facts">
        <div><dt>{say("Firma", "Company")}</dt><dd lang="pl">{companies.find((company) => company.id === invoice.companyId)?.name}</dd></div>
        <div><dt>{say("Wystawiona", "Issued")}</dt><dd>{read("issuedOn", format.day(invoice.issuedOn))}</dd></div>
        <div><dt>{say("Sprzedaż", "Sold")}</dt><dd data-testid="sold">{read("soldOn", invoice.soldOn ? format.day(invoice.soldOn) : <>{read("issuedOn", format.day(invoice.issuedOn))} <small>{say("Daty sprzedaży nie podano, przyjęto datę wystawienia.", "No date of sale is given, so the date of issue is taken.")}</small></>)}</dd></div>
        <div><dt>{say("Termin płatności", "Payment due")}</dt><dd data-testid="due">{read("dueOn", place("unpaid", !!found("unpaid"), invoice.dueOn ? format.day(invoice.dueOn) : say("nie podano daty", "no date given")))}</dd></div>
        <div><dt>{say("Źródło", "Source")}</dt><dd data-testid="source">{place("duplicate", !!found("duplicate"), sourceName(say)[invoice.source])}</dd></div>
        {invoice.category && <div><dt>{say("Kategoria kosztu", "Category of cost")}</dt><dd data-testid="category">{categoryName(say)[invoice.category]}</dd></div>}
        {invoice.original && !invoice.pages && <div><dt>{say("Oryginał", "Original")}</dt><dd><a href={`/api/invoices/${invoice.id}/original`} download={invoice.original}>{invoice.original}</a></dd></div>}
        {invoice.direction === "cost" && (
          <div>
            <dt>{say("Zapłacona", "Paid")}</dt>
            <dd data-testid="paid">
              {invoice.paidOn ? format.day(invoice.paidOn) : say("brak informacji", "not known")}
              {invoice.state !== "rejected" && <> <button type="button" className="txt" disabled={acts.busy} onClick={() => void acts.pay(invoice.id, !invoice.paidOn)}>{invoice.paidOn ? say("Cofnij zapłatę", "Take the payment back") : say("Oznacz jako zapłaconą", "Mark as paid")}</button></>}
            </dd>
          </div>
        )}
      </dl>
      <table className="lines">
        <thead><tr><th scope="col">{invoice.lines.length ? say("Pozycja", "Item") : <span className="vh">{say("Pozycja", "Item")}</span>}</th><th scope="col">{say("Netto", "Net")}</th><th scope="col">VAT</th><th scope="col">{say("Brutto", "Gross")}</th></tr></thead>
        <tbody>
          {invoice.lines.map((line, at) => (
            <tr key={at}>
              <td><span lang="pl">{line.name}</span><small>{place("sums", !!wrongIn("net", at + 1), <>{line.quantity ? format.amount(line.quantity) : read("lines", 0)} <span lang="pl">{line.unit}</span> × {format.price(line.unitPrice)}{line.discount && <>, {say("rabat", "discount")} {format.price(line.discount)}</>}</>)}</small></td>
              <td className="num">{ofLine("net", line.net, at + 1)}</td>
              <td className="num">{ofLine("vat", line.vat, at + 1)}<small>{rateName(say, line.vatRate)}</small></td>
              <td className="num">{format.money(line.gross)}</td>
            </tr>
          ))}
        </tbody>
        <tfoot><tr data-testid="total"><th scope="row">{say("Razem", "Total")}</th>{total("net")}{total("vat")}{total("gross")}</tr></tfoot>
      </table>
      <dl className="facts sides">
        {side("seller", say("Sprzedawca", "Seller"), invoice.seller)}
        {side("buyer", say("Nabywca", "Buyer"), invoice.buyer)}
      </dl>
      {invoice.texts.length > 0 && !invoice.pages && (
        <section className="texts" aria-label={say("Treść dokumentu", "Text of the document")}>
          <h3>{say("Treść dokumentu", "Text of the document")}</h3>
          <p className="q">{say("To, co na fakturze jest poza kwotami. Z tego agent odpowiada na pytania.", "What the invoice says besides the amounts. The agent answers questions from it.")}</p>
          {invoice.texts.map((text, at) => <p key={at} lang="pl">{text}</p>)}
        </section>
      )}
    </div>
  );

  return (
    <>
      {invoice.findings.map((one) => (
        <FindingCard key={one.id} finding={one} here={invoice.id} large={large} onPoint={["sums", "tax_id", "unpaid"].includes(one.kind) ? point : undefined} onCorrect={mayCorrect && !editing ? () => onEdit(true) : undefined} letter={one.kind === "sums" || one.kind === "tax_id" ? letter : undefined} />
      ))}
      {mayCorrect && !editing && (
        <div className={invoice.unsure.length ? "issue" : "note calm"}>
          {invoice.unsure.length > 0 && <><h3>{say("Do uzupełnienia", "To fill in")}</h3><p>{say("Do uzupełnienia lub sprawdzenia", "To fill in or check")}: {invoice.unsure.map((name) => unsureName(say)[name]).join(", ")}. {say("Do tego czasu faktury nie ma w sumach.", "Until then the invoice is not in the sums.")}</p></>}
          <p><b>{invoice.corrected ? say("Wartości zapisał człowiek.", "A person saved the values.") : say("Wartości odczytał model.", "A model read the values.")}</b> {say("Porównaj je z oryginałem, zanim zatwierdzisz.", "Compare them with the original before you approve.")}</p>
          <div className="row"><button type="button" className={invoice.unsure.length ? "main" : undefined} onClick={() => onEdit(true)}>{invoice.unsure.length ? say("Uzupełnij wartości", "Fill in the values") : say("Popraw wartości", "Correct the values")}</button></div>
        </div>
      )}
      {invoice.pages > 0 && !editing && (
        <div className="seg" role="group" aria-label={say("Widok faktury", "View of the invoice")}>
          <button type="button" aria-pressed={!beside} onClick={() => setBeside(false)}>{say("Wartości", "Values")}</button>
          <button type="button" aria-pressed={beside} onClick={() => setBeside(true)}>{say("Obok oryginału", "Beside the original")}</button>
        </div>
      )}
      {invoice.pages > 0 && (beside || editing) ? <div className={editing ? "beside editing" : "beside"}><OriginalPages invoice={invoice} />{values}</div> : values}
      {!editing && <History invoice={invoice} />}
    </>
  );
}
