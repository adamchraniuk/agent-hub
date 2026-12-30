import { useLanguage, useSay } from "language/react";
import { type FormEvent, type ReactNode, useId, useRef, useState } from "react";
import type { Finding, FindingKind, Sums } from "../../../shared/types";
import { send } from "./api";
import { useAction } from "./useAction";
import { findingName, formats, sourceName } from "./words";

export type Open = (invoice: string, point?: FindingKind) => void;

interface Props {
  finding: Finding;
  /** On the list, where the card has to say whose it is. In an Invoice that is clear. */
  company?: string;
  /** The Invoice in which the card stands. */
  here?: string;
  onOpen: Open;
  onChanged: () => void;
}

export function FindingCard({ finding, company, here, onOpen, onChanged }: Props) {
  const say = useSay();
  const format = formats(useLanguage());
  const card = useRef<HTMLLIElement>(null);
  const field = useId();
  const [closing, setClosing] = useState(false);
  const { busy, error, run } = useAction();
  const { id, kind, closed, partner, month } = finding;

  // The card goes away or changes, so the focus moves to the heading above it.
  const change = (path: string, body: unknown = {}) => run(async () => {
    const heading = card.current?.closest("section")?.querySelector<HTMLElement>("h2");
    await send(path, body);
    setClosing(false);
    onChanged();
    heading?.focus();
  });
  function close(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void change(`findings/${id}/close`, { reason: new FormData(event.currentTarget).get("reason") });
  }

  const name = findingName(say)[kind];
  const places: { invoice: string; text: string }[] =
    kind === "duplicate" ? finding.copies.map(({ invoiceId, source }) => ({ invoice: invoiceId, text: `${say("Pokaż", "Show")}: ${sourceName(say)[source]}` }))
    : kind === "missing" ? finding.earlier.slice(0, 1).map(({ invoiceId }) => ({ invoice: invoiceId, text: say("Pokaż ostatnią", "Show the last one") }))
    : finding.invoices.map((invoice) => ({ invoice, text: here ? say("Pokaż miejsce", "Show the place") : say("Pokaż na fakturze", "Show in the invoice") }));

  return (
    <li ref={card} className={closed ? "finding closed" : "finding"} aria-label={name}>
      <p className="top-line"><span className="flag attention">{name}</span>{!here && <small>{month ? format.month(month) : say("Nie odczytano daty", "The date was not read")}</small>}</p>
      {!here && <p className="whose"><b lang="pl">{partner}</b><small>{"number" in finding && <>{finding.number} · </>}<span lang="pl">{company}</span></small></p>}
      <Values finding={finding} />
      {closed && <p className="reason">{say("W porządku", "Fine")}: „<span lang="pl">{closed.reason}</span>” <small>{format.day(closed.at)}</small></p>}
      {closing && (
        <form onSubmit={close}>
          <label htmlFor={field}>{say("Dlaczego to jest w porządku?", "Why is this fine?")}</label>
          <input id={field} name="reason" required maxLength={500} pattern=".*\S.*" autoFocus autoComplete="off" />
          <span className="actions"><button type="submit" className="primary" disabled={busy}>{say("Zamknij uwagę", "Close the finding")}</button><button type="button" onClick={() => setClosing(false)}>{say("Anuluj", "Cancel")}</button></span>
        </form>
      )}
      {error && <p role="alert" className="problem">{error}</p>}
      {!closing && (
        <span className="actions">
          {places.map(({ invoice, text }) => (kind === "duplicate" && invoice === here ? null : <button key={invoice} type="button" onClick={() => onOpen(invoice, kind)}>{text}</button>))}
          {kind === "unpaid" && !closed && <button type="button" disabled={busy} onClick={() => change(`invoices/${finding.invoices[0]}/paid`, { paid: true })}>{say("Jest zapłacona", "It is paid")}</button>}
          {closed
            ? <button type="button" disabled={busy} onClick={() => change(`findings/${id}/reopen`)}>{say("Otwórz ponownie", "Open again")}</button>
            : <button type="button" onClick={() => setClosing(true)}>{say("To jest w porządku…", "This is fine…")}</button>}
        </span>
      )}
    </li>
  );
}

function Values({ finding }: { finding: Finding }) {
  const say = useSay();
  const format = formats(useLanguage());
  const parts: Record<keyof Sums, string> = { net: say("Netto", "Net"), vat: "VAT", gross: say("Brutto", "Gross") };
  const pair = (label: string, value: ReactNode) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>;
  switch (finding.kind) {
    case "duplicate":
      return (
        <>
          <p>{say("Ta sama faktura jest w biurze więcej niż raz. Odrzuć zbędną.", "The same invoice is in the office more than once. Reject the spare one.")}</p>
          <dl className="values">{finding.copies.map(({ invoiceId, source, gross, currency }) => <div key={invoiceId}><dt>{sourceName(say)[source]}</dt><dd>{format.money(gross, currency)}</dd></div>)}</dl>
        </>
      );
    case "sums": {
      const from = (part: keyof Sums, { discount }: { discount?: number }) =>
        part !== "net" ? say("Z jej kwoty netto i stawki", "From its net amount and rate")
          : discount ? say("Z jej ilości, ceny i rabatu", "From its quantity, price and discount") : say("Z jej ilości i ceny", "From its quantity and price");
      return finding.parts.map(({ part, stated, counted, line }) => (
        <dl key={`${part} ${line?.at}`} className="values">
          {pair(line ? `${parts[part]} ${say("w pozycji", "of line")} ${line.at}` : `${parts[part]} ${say("na fakturze", "on the invoice")}`, format.money(stated))}
          {pair(line ? from(part, line) : part === "gross" ? say("Netto i VAT razem", "Net and VAT together") : `${parts[part]} ${say("z pozycji", "from the lines")}`, format.money(counted))}
        </dl>
      ));
    }
    case "tax_id":
      return (
        <>
          <p>{say("Cyfra kontrolna się nie zgadza. Poproś o poprawioną fakturę.", "The check digit is wrong. Ask for a corrected invoice.")}</p>
          <dl className="values">{pair(finding.side === "seller" ? say("NIP sprzedawcy", "Seller's tax no.") : say("NIP nabywcy", "Buyer's tax no."), finding.taxId)}</dl>
        </>
      );
    case "missing": {
      const [last] = finding.earlier;
      return (
        <>
          <p>{say("Przychodziła co miesiąc, a nie ma tej za", "It came every month, but there is none for")} {format.month(finding.month)}.</p>
          {last && <dl className="values">{pair(`${say("Ostatnia", "The last one")}, ${format.day(last.issuedOn)}`, format.money(last.gross, last.currency))}</dl>}
        </>
      );
    }
    case "unpaid":
      return <dl className="values">{pair(say("Termin minął", "Was due"), format.day(finding.dueOn))}{pair(say("Do zapłaty", "To pay"), format.money(finding.gross))}</dl>;
  }
}
