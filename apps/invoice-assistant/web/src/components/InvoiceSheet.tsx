import { localeOf } from "language";
import { useLanguage, useSay } from "language/react";
import { Fragment, type ReactNode, useRef } from "react";
import type { Finding, FindingKind, Invoice, Party, Sums, SumsFinding, Unsure } from "../../../shared/types";
import { useMargin } from "./useMargin";
import { formats, outOfScopeName, rateName, unsureName } from "./words";

interface Props {
  invoice: Invoice;
  /** Beside the original there is no room for a margin. */
  isNarrow: boolean;
  /** The Findings that go in a trial. */
  gone: string[];
  /** Goes to the field of a value that was not read. */
  onFill?: (name: Unsure) => void;
  noteOf: (finding: Finding) => ReactNode;
}

/** An Invoice as a document. Each Finding is a note that follows its place, and a wide sheet draws it in the margin. */
export function InvoiceSheet({ invoice, isNarrow, gone, onFill, noteOf }: Props) {
  const say = useSay();
  const language = useLanguage();
  const format = formats(language);
  const sheet = useRef<HTMLDivElement>(null);
  useMargin(sheet);

  const open = invoice.findings.filter(({ id, closed }) => !closed && !gone.includes(id));
  const found = <Kind extends FindingKind>(kind: Kind) => open.find((one): one is Extract<typeof one, { kind: Kind }> => one.kind === kind);
  const place = (finding: Finding | false | undefined, inside: ReactNode) => (finding ? <mark data-place={finding.kind} data-of={finding.id} tabIndex={-1}>{inside}</mark> : inside);
  const decided = invoice.decisions.at(-1);
  const unread = (name: Unsure) => invoice.unsure.includes(name);
  const gap = (name: Unsure, text: string) => (onFill
    ? <button type="button" className="gap" aria-label={`${unsureName(say)[name]}: ${text}, ${say("uzupełnij", "fill in")}`} onClick={() => onFill(name)}>{text}</button>
    : <mark className="gap">{text}</mark>);
  const read = (name: Unsure, value: ReactNode) => (unread(name) ? gap(name, say("nie odczytano", "not read")) : value);

  const sums = found("sums");
  /** `at` is the number of a line, counted from 1. Without it the whole Invoice is meant. */
  const wrongIn = (part: keyof Sums, at?: number) => sums?.parts.find((one) => one.part === part && one.line?.at === at);
  const firstWrong = ({ parts }: SumsFinding) => Math.min(...parts.map(({ line }) => line?.at ?? Infinity));
  const amount = (part: keyof Sums, value: number, at?: number) => {
    const wrong = wrongIn(part, at);
    return place(!!wrong && sums, <>{format.money(value, invoice.currency)}{wrong && sums && firstWrong(sums) !== (at ?? Infinity) && <small>{say("wychodzi", "comes to")} {format.money(wrong.counted)}</small>}</>);
  };
  const total = (part: keyof Sums) => <td className="num">{read(part, amount(part, invoice[part]))}</td>;
  const side = (which: "seller" | "buyer", name: string, { name: who, taxId, address }: Party) => (
    <div><dt>{name}</dt><dd><b lang="pl">{read(which, who)}</b>{(taxId || unread(`${which}TaxId`)) && <span>{place(open.find((one) => one.kind === "tax_id" && one.side === which), <>{say("NIP", "Tax no.")} {taxId || read(`${which}TaxId`, "")}</>)}{taxId && unread(`${which}TaxId`) && <> {gap(`${which}TaxId`, say("sprawdź", "check"))}</>}</span>}<span lang="pl">{address}</span></dd></div>
  );

  const notes = (which: (finding: Finding) => boolean) => {
    const own = invoice.findings.filter(which);
    return own.length > 0 && <div data-notes>{own.map(noteOf)}</div>;
  };
  /** After a line, counted from 1, or after the total. */
  const noted = (row: number | "total") => {
    const own = invoice.findings.filter((one) => one.kind === "sums" && firstWrong(one) === (row === "total" ? Infinity : row));
    return own.length > 0 && <tr className="noted" data-notes><td colSpan={4}>{own.map(noteOf)}</td></tr>;
  };

  return (
    <div className={isNarrow ? "sheet" : "sheet margined"}>
      <div ref={sheet} className="spread">
        <div className="doc invoice">
          <div className="title"><p>{say("Faktura", "Invoice")}</p><p className="number">{place(found("duplicate"), read("number", invoice.number))}</p></div>
          {notes(({ kind }) => kind === "duplicate")}
          {invoice.outOfScope.length > 0 && <div data-notes><div className="margin" data-note="scope"><h3>{say("Poza zakresem", "Out of scope")}: {invoice.outOfScope.map((why) => outOfScopeName(say)[why]).join(", ")}</h3><p>{say("Asystent nie sprawdza takiej faktury i nie wlicza jej do sum. Pozycje są w oryginale.", "The assistant does not check such an invoice and does not count it in the sums. Its lines are in the original.")}</p></div></div>}
          <dl className="dates">
            <div><dt>{say("Wystawiona", "Issued")}</dt><dd>{read("issuedOn", format.day(invoice.issuedOn))}</dd></div>
            <div><dt>{say("Sprzedaż", "Sold")}</dt><dd data-testid="sold">{read("soldOn", invoice.soldOn ? format.day(invoice.soldOn) : <>{read("issuedOn", format.day(invoice.issuedOn))} <small>{say("Daty sprzedaży nie podano, przyjęto datę wystawienia.", "No date of sale is given, so the date of issue is taken.")}</small></>)}</dd></div>
            <div><dt>{say("Termin płatności", "Payment due")}</dt><dd data-testid="due">{read("dueOn", place(found("unpaid"), invoice.dueOn ? format.day(invoice.dueOn) : say("nie podano daty", "no date given")))}</dd></div>
          </dl>
          {notes(({ kind }) => kind === "unpaid")}
          <dl className="parties">
            {side("seller", say("Sprzedawca", "Seller"), invoice.seller)}
            {side("buyer", say("Nabywca", "Buyer"), invoice.buyer)}
          </dl>
          {notes(({ kind }) => kind === "tax_id")}
          <table className="lines">
            <thead><tr><th scope="col">{invoice.lines.length ? say("Pozycja", "Item") : <span className="vh">{say("Pozycja", "Item")}</span>}</th><th scope="col">{say("Netto", "Net")}</th><th scope="col">VAT</th><th scope="col">{say("Brutto", "Gross")}</th></tr></thead>
            <tbody>
              {invoice.lines.map((line, at) => (
                <Fragment key={at}>
                  <tr>
                    <td><span lang="pl">{line.name}</span><small>{place(!!wrongIn("net", at + 1) && sums, <>{line.quantity ? format.amount(line.quantity) : read("lines", 0)} <span lang="pl">{line.unit}</span> × {format.price(line.unitPrice)}{line.discount && <>, {say("rabat", "discount")} {format.price(line.discount)}</>}</>)}</small></td>
                    <td className="num">{amount("net", line.net, at + 1)}</td>
                    <td className="num">{amount("vat", line.vat, at + 1)}<small>{rateName(say, line.vatRate)}</small></td>
                    <td className="num">{format.money(line.gross)}</td>
                  </tr>
                  {noted(at + 1)}
                </Fragment>
              ))}
            </tbody>
            <tfoot><tr data-testid="total"><th scope="row">{say("Razem", "Total")}{unread("currency") && <small>{say("waluta", "currency")}: {read("currency", "")}</small>}</th>{total("net")}{total("vat")}{total("gross")}</tr>{noted("total")}</tfoot>
          </table>
          {invoice.state !== "to_check" && <p className={invoice.state === "rejected" ? "stamp bad" : "stamp"}>{invoice.state === "rejected" ? say("Odrzucona", "Rejected") : say("Zatwierdzona", "Approved")}{decided?.after === invoice.state && <span>{new Date(decided.at).toLocaleDateString(localeOf(language), { dateStyle: "medium" })}, {decided.by ?? say("gość", "a guest")}</span>}</p>}
          {invoice.texts.length > 0 && !invoice.pages && (
            <section className="texts" aria-label={say("Treść dokumentu", "Text of the document")}>
              <h3>{say("Treść dokumentu", "Text of the document")}</h3>
              {invoice.texts.map((text, at) => <p key={at} lang="pl">{text}</p>)}
            </section>
          )}
        </div>
        <svg aria-hidden="true"><path /><path /></svg>
      </div>
    </div>
  );
}
