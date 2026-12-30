import { useLanguage, useSay } from "language/react";
import { type ReactNode, useEffect, useRef, useState } from "react";
import type { Company, FindingKind } from "../../../shared/types";
import { useActs } from "./acts";
import { DecideBar } from "./DecideBar";
import { InvoiceBody, pointAt } from "./InvoiceBody";
import { Tags } from "./Tags";
import { useInvoice } from "./useInvoice";
import { formats, numberName } from "./words";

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
  onWrite?: (company: string, month: string | null) => void;
  /** Where to go after the decision. */
  next: ReactNode;
}

export function InvoiceView({ id, companies, version, point, quiet, back, isFar, onBack, onWrite, next }: Props) {
  const say = useSay();
  const format = formats(useLanguage());
  const { body: invoice, error, again } = useInvoice(id, version);
  const view = useRef<HTMLElement>(null);
  const [editing, setEditing] = useState(false);

  const shown = invoice?.id;
  useEffect(() => {
    if (shown && !(point && pointAt(view.current, point.kind)) && !quiet) view.current?.querySelector<HTMLElement>("h2")?.focus();
  }, [shown, point, quiet]);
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
    <section ref={view} className="paper" aria-label={say("Faktura", "Invoice")}>
      <div className="pad">
        <button type="button" className={isFar ? "txt back far" : "txt back"} onClick={onBack}>{back}</button>
        {error && <p role="alert" className="error">{error} <button type="button" className="s" onClick={again}>{say("Spróbuj ponownie", "Try again")}</button></p>}
        {!invoice && !error && <p className="q">{say("Wczytuję fakturę…", "Loading the invoice…")}</p>}
        {invoice && (
          <>
            <div className="head">
              <h2 tabIndex={-1}><span lang="pl">{invoice.partner || say("Nie odczytano nazwy", "The name was not read")}</span> <small>{numberName(say, invoice)}</small></h2>
              <p className="huge num">{invoice.unsure.includes("gross") || invoice.unsure.includes("currency") ? "?" : format.money(invoice.gross, invoice.currency)}</p>
              <Tags invoice={invoice} />
            </div>
            <InvoiceBody invoice={invoice} companies={companies} view={view} editing={editable} onEdit={setEditing} onWrite={onWrite && (() => onWrite(invoice.companyId, invoice.unsure.includes("issuedOn") ? null : invoice.issuedOn.slice(0, 7)))} />
          </>
        )}
      </div>
      {invoice && !editable && <DecideBar invoice={invoice}>{invoice.state !== "to_check" && next}</DecideBar>}
    </section>
  );
}
