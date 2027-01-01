import { useLanguage, useSay } from "language/react";
import { type RefObject, useEffect, useRef, useState } from "react";
import type { Company, FindingKind, Invoice, Unsure } from "../../../shared/types";
import { useActs } from "./acts";
import { CorrectForm } from "./CorrectForm";
import { FindingCard } from "./FindingCard";
import { History } from "./History";
import { InvoiceSheet } from "./InvoiceSheet";
import { OriginalPages } from "./OriginalPages";
import type { Letter } from "./useLetters";
import { categoryName, formats, sourceName, unsureName } from "./words";

/** Brings the place in the Invoice to which a Finding points into view. */
export function pointAt(root: HTMLElement | null, kind: FindingKind): boolean {
  const place = root?.querySelector<HTMLElement>(`[data-place=${CSS.escape(kind)}]`);
  place?.scrollIntoView({ block: "center" });
  place?.focus({ preventScroll: true });
  return !!place;
}

const FIELDS: Record<Unsure, string> = {
  number: "[name=number]", issuedOn: "[name=issuedOn]", soldOn: "[name=soldOn]", dueOn: "[name=dueOn]", seller: "[name='seller.name']", sellerTaxId: "[name='seller.taxId']", buyer: "[name='buyer.name']", buyerTaxId: "[name='buyer.taxId']",
  net: "[name=net]", vat: "[name=vat]", gross: "[name=gross]", currency: "label.missing input[maxlength='3']", lines: ".missing input:invalid",
};

interface Props {
  invoice: Invoice;
  companies: Company[];
  /** Around the whole view. */
  view: RefObject<HTMLElement | null>;
  editing: boolean;
  onEdit: (editing: boolean) => void;
  /** As if it were paid today. */
  trial: boolean;
  letter?: Letter;
}

/** All of an Invoice between its heading and the decision, the same on the desk and in the queue. */
export function InvoiceBody({ invoice, companies, view, editing, onEdit, trial, letter }: Props) {
  const say = useSay();
  const format = formats(useLanguage());
  const acts = useActs();
  const [beside, setBeside] = useState(invoice.byModel);
  const isBeside = invoice.pages > 0 && (beside || editing);
  const mayCorrect = invoice.byModel && invoice.state === "to_check";

  /** From a gap in the document to its field. */
  const sought = useRef<Unsure | null>(null);
  const isEditing = editing && mayCorrect;
  useEffect(() => {
    if (isEditing && sought.current) view.current?.querySelector<HTMLElement>(FIELDS[sought.current])?.focus();
    sought.current = null;
  }, [isEditing]);

  const asking = invoice.findings.filter(({ kind, closed }) => !closed && (kind === "tax_id" || kind === "sums"));
  const first = asking.find(({ kind }) => kind === "tax_id") ?? asking[0];
  const isTrial = trial && invoice.ifPaid.length > 0;
  const finish = () => { onEdit(false); view.current?.querySelector<HTMLElement>("h2")?.focus(); };

  const values = isEditing ? (
    <div className="desk-sheet"><CorrectForm invoice={invoice} onCancel={finish} onSaved={() => { finish(); acts.tell({ text: say("Wartości zapisane, uwagi policzone od nowa.", "The values are saved, and the findings are counted again.") }); acts.refresh(); }} /></div>
  ) : (
    <div className="values">
      <InvoiceSheet invoice={invoice} isNarrow={isBeside} gone={isTrial ? invoice.ifPaid : []} onFill={mayCorrect ? (name) => { sought.current = name; onEdit(true); } : undefined} noteOf={(one) => <FindingCard key={one.id} finding={one} here={invoice.id} isSecond={one.id !== first?.id} isGone={isTrial && invoice.ifPaid.includes(one.id)} onCorrect={mayCorrect ? () => onEdit(true) : undefined} letter={one.kind === "sums" || one.kind === "tax_id" ? letter : undefined} />} />
      <section className="office" aria-label={say("W biurze", "In the office")}>
        <h3>{say("W biurze", "In the office")}</h3>
        <dl className="facts">
          <div><dt>{say("Firma", "Company")}</dt><dd lang="pl">{companies.find((company) => company.id === invoice.companyId)?.name}</dd></div>
          <div><dt>{say("Źródło", "Source")}</dt><dd data-testid="source">{sourceName(say)[invoice.source]}</dd></div>
          {invoice.category && <div><dt>{say("Kategoria kosztu", "Category of cost")}</dt><dd data-testid="category">{categoryName(say)[invoice.category]}</dd></div>}
          {invoice.original && !invoice.pages && <div><dt>{say("Oryginał", "Original")}</dt><dd><a href={`/api/invoices/${invoice.id}/original`} download={invoice.original}>{invoice.original}</a></dd></div>}
          {invoice.direction === "cost" && (
            <div>
              <dt>{say("Zapłacona", "Paid")}</dt>
              <dd data-testid="paid">
                {isTrial ? say("dziś, na próbę", "today, as a trial") : invoice.paidOn ? format.day(invoice.paidOn) : say("brak informacji", "not known")}
                {invoice.state !== "rejected" && !isTrial && <> <button type="button" className="txt" disabled={acts.busy} onClick={() => void acts.pay(invoice.id, !invoice.paidOn)}>{invoice.paidOn ? say("Cofnij zapłatę", "Take the payment back") : say("Oznacz jako zapłaconą", "Mark as paid")}</button></>}
              </dd>
            </div>
          )}
        </dl>
      </section>
    </div>
  );

  return (
    <>
      {editing && invoice.findings.length > 0 && <div className="doc invoice">{invoice.findings.map((one) => <FindingCard key={one.id} finding={one} here={invoice.id} />)}</div>}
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
      {isBeside ? <div className={editing ? "beside editing" : "beside"}><OriginalPages invoice={invoice} />{values}</div> : values}
      {!editing && <History invoice={invoice} />}
    </>
  );
}
