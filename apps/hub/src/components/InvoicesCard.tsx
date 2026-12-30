import { say } from "language";
import type { InvoicesData, InvoicesView } from "@/lib/contract";

interface Props {
  data: InvoicesData;
  /** `shown` when this answer is in the panel now. */
  chat: { shown: boolean; onShow: (view: InvoicesView) => void };
}

export function InvoicesCard({ data: { title, label, attention, rows, basis, more, view }, chat: { shown, onShow } }: Props) {
  const open = (invoice: string) => onShow({ ...view, invoice });
  const { invoice: _, ...around } = view;
  const choose = (waiting: string) => onShow({ ...around, import: waiting });
  return (
    <section className={`card invoices ${attention ? "warn" : ""}`} aria-label={title}>
      <header><span className="card-title">{title}</span><span className="card-label">{label}</span></header>
      {rows.length > 0 && (
        <ul className="lines">{rows.map(({ title: name, detail, amount, tag, invoice, import: waiting }, at) => (
          <li key={at}><span>{tag && <span className="tag later">{tag}</span>}{invoice ? <button type="button" className="link" onClick={() => open(invoice)}>{name}</button> : waiting ? <button type="button" className="link" onClick={() => choose(waiting)}>{name}</button> : <strong>{name}</strong>}<small>{detail}</small></span><span className="money">{amount}</span></li>
        ))}</ul>
      )}
      {basis.length > 0 && (
        <details><summary>{say("Na podstawie faktur", "Based on the invoices")}: {basis.length}</summary>
          <ul className="lines">{basis.map(({ invoice, number, partner, amount }) => <li key={invoice}><span><button type="button" className="link" onClick={() => open(invoice)}>{number}</button><small>{partner}</small></span><span className="money">{amount}</span></li>)}</ul>
        </details>
      )}
      {more && <p className="quiet">{more}</p>}
      {!shown && <div className="actions"><button type="button" onClick={() => onShow(view)}>{say("Otwórz panel", "Open the panel")}</button></div>}
    </section>
  );
}
