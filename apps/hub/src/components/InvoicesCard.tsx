import { say } from "language";
import type { InvoicesData, InvoicesView } from "@/lib/contract";
import { TrailLink } from "./TrailLink";

interface Props {
  data: InvoicesData;
  chat: { onShow: (view: InvoicesView) => void };
}

export function InvoicesCard({ data: { title, label, attention, rows, basis, more, view }, chat: { onShow } }: Props) {
  const open = (invoice: string) => onShow({ ...view, invoice });
  const { invoice: _, ...around } = view;
  const choose = (waiting: string) => onShow({ ...around, import: waiting });
  return (
    <section className={`card invoices ${attention ? "warn" : ""}`} aria-label={title}>
      <header><span className="card-title">{title}</span><span className="card-label">{label}</span></header>
      {rows.length > 0 && (
        <ul className="lines">{rows.map(({ title: name, detail, amount, tag, invoice, import: waiting }, at) => (
          <li key={at}><span>{tag && <span className="tag later">{tag}</span>}{invoice ? <button type="button" className="txt" onClick={() => open(invoice)}>{name}</button> : waiting ? <button type="button" className="txt" onClick={() => choose(waiting)}>{name}</button> : <strong>{name}</strong>}<small>{detail}</small>{invoice && <TrailLink className="to-trail" kind="invoice" id={invoice} of={name} />}</span><span className="money">{amount}</span></li>
        ))}</ul>
      )}
      {basis.length > 0 && (
        <details><summary>{say("Na podstawie faktur", "Based on the invoices")}: {basis.length}</summary>
          <ul className="lines">{basis.map(({ invoice, number, partner, amount }) => <li key={invoice}><span><button type="button" className="txt" onClick={() => open(invoice)}>{number}</button><small>{partner}</small></span><span className="money">{amount}</span></li>)}</ul>
        </details>
      )}
      {more && <p className="quiet">{more}</p>}
      <div className="actions"><button type="button" className="main" onClick={() => onShow(view)}>{say("Otwórz faktury", "Open the invoices")}</button></div>
    </section>
  );
}
