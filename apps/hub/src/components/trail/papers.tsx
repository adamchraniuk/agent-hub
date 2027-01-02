import { inSpoken, say } from "language";
import Link from "next/link";
import type { ReactNode } from "react";
import type { InvoicesView, SaidFinding, TrailArtifact, TrailInvoice } from "@/lib/contract";
import { amountsIn, goesIfPaid, type Moment, type ValueKind } from "@/lib/trail/moments";
import { dated } from "../api";
import { dayName, money, monthName } from "../MonthReportCard";
import { productName } from "../northdeskFormat";
import { invoiceQuantity, orderQuantity, zloty } from "./words";

export interface PaperProps {
  moment: Moment;
  invoices: TrailInvoice[];
  /** The Invoice that is paid only in the trial. */
  paid: TrailInvoice | null;
  onOpen: (title: string, view: InvoicesView) => void;
}

const V = ({ of, children }: { of: ValueKind; children: ReactNode }) => <span data-v={of}>{children}</span>;
const Row = ({ name, more, children }: { name: ReactNode; more?: ReactNode; children: ReactNode }) => <tr><td>{name}{more && <small>{more}</small>}</td><td>{children}</td></tr>;
const Stamp = ({ tone = "", children, at }: { tone?: string; children: ReactNode; at?: string | null }) => <p className={`stamp ${tone}`}>{children}{at && <span>{at}</span>}</p>;

function Findings({ of, paid }: { of: SaidFinding[]; paid: TrailInvoice | null }) {
  return of.map((finding, at) => {
    const { tag, detail, amount } = inSpoken(finding.said);
    const words = <><b>{tag}</b>{[detail, amount].filter(Boolean).join(" · ")}</>;
    return paid && goesIfPaid(finding, paid) ? <div key={at} className="margin off"><del>{words}</del><b>{say("Na próbę: ta uwaga znika", "Trial: this finding goes")}</b></div> : <div key={at} className="margin">{words}</div>;
  });
}

function Versions({ of: { id, version, last, others }, gone }: { of: TrailArtifact; gone: string }) {
  const link = (one: number) => <Link key={one} href={`/artifacts/${encodeURIComponent(id)}?v=${one}`}>v{one}</Link>;
  return (
    <>
      <p className="ends"><Link href={`/artifacts/${encodeURIComponent(id)}?v=${version}`}>{say(`Otwórz zapisaną wersję v${version}`, `Open the saved version v${version}`)}</Link></p>
      {last > version && <small>{gone}</small>}
      {others.length > 0 && <details><summary>{say("Inne wersje z tą fakturą", "Other versions with this invoice")}: {others.length}</summary><p className="ends">{others.map(link)}</p></details>}
    </>
  );
}

export function Paper({ moment, invoices, paid, onOpen }: PaperProps) {
  switch (moment.kind) {
    case "request": {
      const { text, conversation } = moment.request;
      return <div className="doc asked"><p className="said-words">{text}</p><p className="ends"><Link href={`/?c=${encodeURIComponent(conversation.id)}`}>{say("Otwórz rozmowę", "Open the conversation")}</Link></p></div>;
    }
    case "order": {
      const { id, company, lines, total, totalGross } = moment.order;
      return (
        <div className="doc order">
          <small>{say("Northdesk, prośba o zamówienie", "Northdesk, order request")}</small><h2>{id}</h2>
          <p><V of="company">{company}</V></p>
          <table><tbody>
            {lines.map((line, at) => <Row key={at} name={productName(line)} more={<><V of="quantity">{orderQuantity(line)}</V> × {zloty(line.unitPrice)}</>}>{zloty(line.quantity * line.unitPrice)}</Row>)}
            <Row name="VAT">{zloty(totalGross - total)}</Row>
            <tr className="sum"><td>{say("Razem", "Total")}</td><td><V of="amount">{zloty(totalGross)}</V></td></tr>
          </tbody></table>
          {moment.from === "chat" && <p className="margin">{say("Tak zamówienie wygląda w rozmowie. W Northdesk jego stan może być nowszy.", "This is the order as the conversation has it. Northdesk may have a newer state.")}</p>}
        </div>
      );
    }
    case "decision": {
      const { id, status, decidedAt } = moment.order;
      const at = decidedAt && dated(decidedAt);
      return (
        <div className="doc order">
          <small>{say("Zaplecze Northdesk", "Northdesk back office")}</small><h2>{id}</h2>
          {status === "accepted" ? <Stamp at={at}>{say("Przyjęte", "Accepted")}</Stamp> : status === "rejected" ? <Stamp tone="bad" at={at}>{say("Odrzucone", "Rejected")}</Stamp> : <Stamp tone="off" at={at}>{say("Wycofane", "Withdrawn")}</Stamp>}
        </div>
      );
    }
    case "invoice": {
      const { number, company, seller, buyer, issuedOn, dueOn, paidOn, currency, vat, gross, lines, state, decisions, findings, view } = moment.invoice;
      const unread = say("nieodczytane", "not read");
      const own = paid?.id === moment.invoice.id ? paid : null;
      const last = decisions.at(-1);
      return (
        <div className="doc inv">
          <small>{say("Księgi firmy", "Books of")} {company}</small><h2>{number || say("Faktura bez numeru", "Invoice without a number")}</h2>
          <dl><div><dt>{say("Sprzedawca", "Seller")}</dt><dd>{seller || unread}</dd></div><div><dt>{say("Nabywca", "Buyer")}</dt><dd>{buyer ? <V of="company">{buyer}</V> : unread}</dd></div>
            <div><dt>{say("Wystawiona", "Issued")}</dt><dd>{issuedOn ? dayName(issuedOn) : unread}</dd></div><div><dt>{say("Termin zapłaty", "Payment due")}</dt><dd>{dueOn ? dayName(dueOn) : say("nie podano", "not given")}</dd></div></dl>
          <table><tbody>
            {lines.map((line, at) => <Row key={at} name={line.name} more={<><V of="quantity">{invoiceQuantity(line)}</V> × {money(line.unitPrice, currency)}</>}>{money(line.net, currency)}</Row>)}
            {vat !== null && <Row name="VAT">{money(vat, currency)}</Row>}
            <tr className="sum"><td>{say("Razem", "Total")}</td><td>{gross === null ? unread : <V of="amount">{money(gross, currency)}</V>}</td></tr>
          </tbody></table>
          {state === "rejected" ? <Stamp tone="bad" at={last && dated(last.at)}>{say("Odrzucona", "Rejected")}</Stamp> : state === "approved" ? <Stamp at={last && dated(last.at)}>{say("Zatwierdzona", "Approved")}</Stamp> : <p><small>{say("Czeka na decyzję.", "Waits for a decision.")}</small></p>}
          {paidOn && <p>{say("Zapłacona", "Paid")} {dayName(paidOn)}</p>}
          {own && <p className="margin off"><b>{say("Na próbę: zapłacona dziś", "Trial: paid today")}</b></p>}
          <Findings of={findings} paid={own} />
          <p className="ends"><button type="button" className="txt" onClick={() => onOpen(number, view)}>{say("Otwórz fakturę", "Open the invoice")}</button></p>
        </div>
      );
    }
    case "report": {
      const { artifact, artifact: { content: { company, month, totals, invoices: rows, findings } } } = moment;
      const own = findings.filter(({ invoice }) => rows.some(({ id }) => id === invoice));
      const isCost = rows.some(({ direction }) => direction === "cost");
      return (
        <div className="doc">
          <small>{say("Raport miesiąca", "Month report")}</small><h2>{monthName(month)}</h2>
          <p>{isCost ? <V of="company">{company}</V> : company}</p>
          <table><tbody>
            {rows.map(({ id, number, partner, direction, gross, currency }) => <Row key={id} name={direction === "sales" ? <V of="company">{partner}</V> : partner} more={number}>{gross === null ? "?" : <V of="amount">{money(gross, currency)}</V>}</Row>)}
            {totals.filter(({ direction }) => rows.some((row) => row.direction === direction)).map(({ direction, gross, invoices: count }) => <tr className="sum" key={direction}><td>{direction === "sales" ? say("Sprzedaż w miesiącu", "Sales of the month") : say("Koszty w miesiącu", "Costs of the month")}<small>{say("liczba faktur", "invoices")}: {count}</small></td><td>{money(gross)}</td></tr>)}
          </tbody></table>
          <Findings of={own} paid={paid} />
          {findings.length > own.length && <p><small>{say("Uwagi do innych faktur", "Findings about other invoices")}: {findings.length - own.length}</small></p>}
          <Versions of={artifact} gone={say("W najnowszej wersji raportu nie ma już tej faktury.", "The newest version of the report no longer has this invoice.")} />
        </div>
      );
    }
    case "message": {
      const { artifact, artifact: { content } } = moment;
      const needless = !!paid && content.about.length > 0 && content.about.every((finding) => goesIfPaid(finding, paid));
      let at = 0;
      const body: ReactNode[] = [];
      for (const { from, to } of amountsIn(content, invoices)) {
        body.push(content.body.slice(at, from), <V key={from} of="amount">{content.body.slice(from, to)}</V>);
        at = to;
      }
      body.push(content.body.slice(at));
      const title = say(`Wiadomość do firmy ${content.company}`, `Message to ${content.company}`);
      return (
        <div className="doc">
          <small>{title}</small>
          {needless && <p className="margin off"><b>{say("Na próbę: ta wiadomość byłaby niepotrzebna", "Trial: this message would not be needed")}</b></p>}
          <div className={needless ? "needless" : undefined} lang={content.language}><h2>{content.subject}</h2><p className="letter-body">{body}</p></div>
          {!needless && content.about.some((finding) => paid && goesIfPaid(finding, paid)) && <p className="margin off"><b>{say("Na próbę: część spraw z tej wiadomości znika", "Trial: some matters of this message go")}</b></p>}
          {content.sentAt ? <Stamp at={say(`${dated(content.sentAt)}, symulacja`, `${dated(content.sentAt)}, simulated`)}>{say("Wysłana", "Sent")}</Stamp> : <p><small>{content.edited ? say("Szkic, poprawiony. Jeszcze nie wysłany.", "Draft, edited. Not sent yet.") : say("Szkic agenta. Jeszcze nie wysłany.", "Draft of the agent. Not sent yet.")}</small></p>}
          <p className="ends"><button type="button" className="txt" onClick={() => onOpen(title, content.view)}>{content.sentAt ? say("Otwórz wiadomość", "Open the message") : say("Popraw albo wyślij", "Edit or send")}</button></p>
          <Versions of={artifact} gone={say("Najnowsza wersja wiadomości nie dotyczy już tej faktury.", "The newest version of the message is no longer about this invoice.")} />
        </div>
      );
    }
  }
}
