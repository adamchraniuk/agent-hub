import { useSay } from "language/react";
import { type ReactNode, useEffect, useRef, useState } from "react";
import type { Company, FindingKind } from "../../../shared/types";
import { useActs } from "./acts";
import { DecideBar } from "./DecideBar";
import { DeleteInvoice } from "./DeleteInvoice";
import { InvoiceBody, pointAt } from "./InvoiceBody";
import { StateTag } from "./Tags";
import { useInvoice } from "./useInvoice";
import type { LetterOf } from "./useLetters";
import { numberName } from "./words";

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
  back: string;
  /** Leads somewhere else than to the list, which stands beside. */
  isFar: boolean;
  onBack: () => void;
  onDeleted: () => void;
  letterOf: LetterOf;
  /** Where to go after the decision. */
  next: ReactNode;
}

export function InvoiceView({ id, companies, version, point, quiet, back, isFar, onBack, onDeleted, letterOf, next }: Props) {
  const say = useSay();
  const { body: invoice, error, missing, again } = useInvoice(id, version);
  const view = useRef<HTMLElement>(null);
  const [editing, setEditing] = useState(false);
  const [trial, setTrial] = useState(false);

  const shown = invoice?.id;
  useEffect(() => {
    if (shown && !(point && pointAt(view.current, point.kind)) && !quiet) view.current?.querySelector<HTMLElement>("h2")?.focus();
  }, [shown, point, quiet]);
  const absent = useRef<HTMLHeadingElement>(null);
  useEffect(() => { if (missing && !quiet) absent.current?.focus(); }, [missing, quiet]);
  const state = invoice?.state;
  const before = useRef(state);
  const due = useRef(false);
  const { busy } = useActs();
  useEffect(() => {
    if (before.current && state !== before.current) due.current = true;
    before.current = state;
    if (!due.current || busy) return;
    due.current = false;
    const { activeElement } = document;
    if (activeElement === document.body || view.current?.contains(activeElement)) view.current?.querySelector<HTMLElement>(".end button:not(:disabled)")?.focus();
  }, [state, busy]);
  const editable = editing && state === "to_check";

  return (
    <section ref={view} className="paper on-desk" aria-label={say("Faktura", "Invoice")}>
      <div className="pad">
        {!missing && <button type="button" className={isFar ? "txt back far" : "txt back"} onClick={onBack}>{back}</button>}
        {missing && (
          <>
            <div className="head" role="alert"><h2 ref={absent} tabIndex={-1}>{say("Tej faktury już nie ma", "This invoice is not there any more")}</h2></div>
            <p>{say("Mogła zostać usunięta razem z plikiem.", "It may have been deleted with its file.")}</p>
            <p><button type="button" className="s" onClick={onBack}>{back}</button></p>
          </>
        )}
        {error && !missing && <p role="alert" className="error">{error} <button type="button" className="s" onClick={again}>{say("Spróbuj ponownie", "Try again")}</button></p>}
        {!invoice && !error && <p className="q">{say("Wczytuję fakturę…", "Loading the invoice…")}</p>}
        {invoice && (
          <>
            <div className="head">
              <h2 tabIndex={-1}><span lang="pl">{invoice.partner || say("Nie odczytano nazwy", "The name was not read")}</span> <small>{numberName(say, invoice)}</small></h2>
              <StateTag state={invoice.state} />
            </div>
            <InvoiceBody invoice={invoice} companies={companies} view={view} editing={editable} trial={trial} onEdit={setEditing} letter={letterOf(invoice.companyId, invoice.unsure.includes("issuedOn") ? null : invoice.issuedOn.slice(0, 7))} />
            {!editable && invoice.source === "file" && invoice.original && <section className="office"><DeleteInvoice id={invoice.id} onDeleted={onDeleted} /></section>}
          </>
        )}
      </div>
      {invoice && !editable && <DecideBar invoice={invoice} trial={trial} onTrial={setTrial}>{invoice.state !== "to_check" && next}</DecideBar>}
    </section>
  );
}
