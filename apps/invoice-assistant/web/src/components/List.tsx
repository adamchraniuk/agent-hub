import { useLanguage, useSay } from "language/react";
import { type ReactNode, useState } from "react";
import { type Company, type Direction, type InvoiceList, type InvoiceSummary, STOPS_APPROVAL } from "../../../shared/types";
import { DecideButtons } from "./DecideButtons";
import { WaitingNote } from "./WaitingNote";
import { categoryName, directionName, findingName, formats, numberName, outOfScopeName, sourceName, stateName } from "./words";

const DIRECTIONS: Direction[] = ["sales", "cost"];
/** What a model read has to be seen by a person first, so it is marked one by one. */
const isClean = ({ state, attention, outOfScope, unsure, byModel, corrected }: InvoiceSummary) => state === "to_check" && (!byModel || corrected) && !unsure.length && !outOfScope.length && !attention.some((kind) => STOPS_APPROVAL.includes(kind));

interface Props extends InvoiceList {
  companies: Company[];
  loading: boolean;
  opened: string | null;
  csv: string;
  onOpen: (id: string) => void;
  onDecided: (said: string) => void;
  /** Stands above everything else. */
  children: ReactNode;
}

export function List({ invoices, sums, waiting, undated, companies, loading, opened, csv, onOpen, onDecided, children }: Props) {
  const say = useSay();
  const format = formats(useLanguage());
  const [marked, setMarked] = useState<ReadonlySet<string>>(new Set());
  const nameOf = new Map(companies.map(({ id, name }) => [id, name]));
  const outside = invoices.some(({ state, outOfScope }) => state === "rejected" || outOfScope.length);
  const clean = invoices.filter(isClean).map(({ id }) => id);
  const chosen = invoices.filter(({ id, state }) => marked.has(id) && state === "to_check").map(({ id }) => id);
  const mark = (id: string, on: boolean) => setMarked((before) => new Set(on ? [...before, id] : [...before].filter((one) => one !== id)));
  return (
    <section className="pane list" aria-label={say("Lista faktur", "List of invoices")} aria-busy={loading}>
      {children}
      <div className="sums">
        {DIRECTIONS.map((direction) => (
          <div key={direction} className={`sum ${direction}`} data-testid={`sum-${direction}`}>
            <h2>{direction === "sales" ? say("Sprzedaż", "Sales") : say("Koszty", "Costs")}</h2>
            <strong>{format.money(sums[direction].gross)}</strong>
            <small><span>{say("netto", "net")} {format.money(sums[direction].net)}</span> <span>VAT {format.money(sums[direction].vat)}</span></small>
          </div>
        ))}
      </div>
      <WaitingNote beside="list" waiting={waiting} undated={undated} />
      <p className="quiet">
        {say("Liczba faktur", "Invoices")}: <span data-testid="count">{invoices.length}</span>. {outside && say("Odrzucone i poza zakresem nie wchodzą do sum.", "Rejected ones and those out of scope are not in the sums.")}
      </p>
      <div className="deciding" role="group" aria-label={say("Decyzje o fakturach", "Decisions about invoices")}>
        {chosen.length > 0 ? (
          <>
            <span>{say("Zaznaczone", "Marked")}: <b data-testid="marked">{chosen.length}</b></span>
            <DecideButtons ids={chosen} onDecided={(said) => { setMarked(new Set()); onDecided(said); }} />
            <button type="button" onClick={() => setMarked(new Set())}>{say("Odznacz", "Unmark")}</button>
          </>
        ) : clean.length > 0 && <button type="button" onClick={() => setMarked(new Set(clean))}>{say("Zaznacz do zatwierdzenia", "Mark all to approve")}: {clean.length}</button>}
        <a className="csv" href={csv} download>{say("CSV zatwierdzonych", "CSV of approved ones")}</a>
      </div>
      {invoices.length === 0 && <p className="empty">{say("Żadna faktura nie pasuje do tych filtrów.", "No invoice fits these filters.")}</p>}
      <ul className="rows" aria-label={say("Faktury", "Invoices")}>
        {invoices.map((one) => (
          <li key={one.id} className={one.attention.length || one.unsure.length ? "marked" : undefined}>
            {one.state === "to_check" ? <input type="checkbox" aria-label={`${say("Zaznacz", "Mark")} ${numberName(say, one)}, ${sourceName(say)[one.source]}`} checked={marked.has(one.id)} onChange={({ target }) => mark(one.id, target.checked)} /> : <span className="no-box" />}
            <button type="button" id={`invoice-${one.id}`} className={`row ${one.direction}`} aria-current={one.id === opened || undefined} onClick={() => onOpen(one.id)}>
              <span className="who">
                <b lang="pl">{one.partner}</b><small>{numberName(say, one)}</small>
                {(one.byModel || one.attention.length > 0 || one.outOfScope.length > 0) && (
                  <span className="flags">
                    {one.byModel && <span className="flag model">{one.corrected ? say("Model, poprawiona", "Model, corrected") : say("Odczytał model", "Read by a model")}</span>}
                    {one.unsure.length > 0 && <span className="flag attention">{say("Do uzupełnienia", "To fill in")}</span>}
                    {one.attention.map((kind) => <span key={kind} className="flag attention">{findingName(say)[kind]}</span>)}
                    {one.outOfScope.length > 0 && <span className="flag outside">{say("Poza zakresem", "Out of scope")}: {one.outOfScope.map((why) => outOfScopeName(say)[why]).join(", ")}</span>}
                  </span>
                )}
              </span>
              <span className="company" lang="pl">{nameOf.get(one.companyId)}</span>
              <span className="when">{one.unsure.includes("issuedOn") ? "?" : format.day(one.issuedOn)}</span>
              <span className="source">{sourceName(say)[one.source]}</span>
              <span className="state"><span className={`flag ${one.state}`}>{stateName(say)[one.state]}</span></span>
              <span className="amount"><b>{one.unsure.includes("gross") || one.unsure.includes("currency") ? "?" : format.money(one.gross, one.currency)}</b><small>{one.category ? categoryName(say)[one.category] : directionName(say)[one.direction]}</small></span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
