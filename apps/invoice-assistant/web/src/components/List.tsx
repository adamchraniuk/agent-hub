import { useLanguage, useSay } from "language/react";
import type { Company, Direction, InvoiceList } from "../../../shared/types";
import { directionName, formats, sourceName, stateName } from "./words";

const DIRECTIONS: Direction[] = ["sales", "cost"];

export function List({ invoices, sums, companies, waiting, opened, onOpen }: InvoiceList & { companies: Company[]; waiting: boolean; opened: string | null; onOpen: (id: string) => void }) {
  const say = useSay();
  const format = formats(useLanguage());
  const nameOf = new Map(companies.map(({ id, name }) => [id, name]));
  const rejected = invoices.some(({ state }) => state === "rejected");
  return (
    <section className="pane list" aria-label={say("Lista faktur", "List of invoices")} aria-busy={waiting}>
      <div className="sums">
        {DIRECTIONS.map((direction) => (
          <div key={direction} className={`sum ${direction}`} data-testid={`sum-${direction}`}>
            <h2>{direction === "sales" ? say("Sprzedaż", "Sales") : say("Koszty", "Costs")}</h2>
            <strong>{format.money(sums[direction].gross)}</strong>
            <small><span>{say("netto", "net")} {format.money(sums[direction].net)}</span> <span>VAT {format.money(sums[direction].vat)}</span></small>
          </div>
        ))}
      </div>
      <p className="quiet">
        {say("Liczba faktur", "Invoices")}: <span data-testid="count">{invoices.length}</span>. {rejected && say("Odrzucone nie wchodzą do sum.", "Rejected ones are not in the sums.")}
      </p>
      {invoices.length === 0 && <p className="empty">{say("Żadna faktura nie pasuje do tych filtrów.", "No invoice fits these filters.")}</p>}
      <ul>
        {invoices.map((one) => (
          <li key={one.id}>
            <button type="button" id={`invoice-${one.id}`} className={`row ${one.direction}`} aria-current={one.id === opened || undefined} onClick={() => onOpen(one.id)}>
              <span className="who"><b lang="pl">{one.partner}</b><small>{one.number}</small></span>
              <span className="company" lang="pl">{nameOf.get(one.companyId)}</span>
              <span className="when">{format.day(one.issuedOn)}</span>
              <span className="source">{sourceName(say)[one.source]}</span>
              <span className="state"><span className={`flag ${one.state}`}>{stateName(say)[one.state]}</span></span>
              <span className="amount"><b>{format.money(one.gross)}</b><small>{directionName(say)[one.direction]}</small></span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
