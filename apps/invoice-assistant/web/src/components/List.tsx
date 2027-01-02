import { useLanguage, useSay } from "language/react";
import { useRef, useState } from "react";
import { Menu } from "ui/react";
import { type Finding, type InvoiceSummary, SOURCES, type Waiting } from "../../../shared/types";
import { useActs } from "./acts";
import type { Case } from "../../../shared/cases";
import { ConfirmDialog } from "./ConfirmDialog";
import { type Filters, isClean, isFound, isShown, type Shown, sumsOf } from "./filters";
import { Scope, type ScopeProps } from "./Scope";
import { Tags } from "./Tags";
import { WaitingNote } from "./WaitingNote";
import { findingLine, findingTitle, formats, numberName, sourceName, stateName } from "./words";

interface Props extends ScopeProps, Waiting {
  invoices: InvoiceSummary[];
  findings: Finding[];
  cases: Case[];
  filters: Filters;
  loading: boolean;
  /** The Invoice or the Finding beside the list. */
  opened: string | null;
  csv: string;
  onFilter: (change: Partial<Filters>) => void;
  onFinding: (id: string) => void;
  onQueue: () => void;
  onAdd: () => void;
  onRestore: () => void;
}

export function List({ invoices, findings, cases, filters, waiting, undated, loading, opened, csv, onFilter, onFinding, onQueue, onAdd, onRestore, ...scope }: Props) {
  const say = useSay();
  const language = useLanguage();
  const format = formats(language);
  const acts = useActs();
  /** Null when the person is not marking. */
  const [marked, setMarked] = useState<ReadonlySet<string> | null>(null);
  const [wanted, setWanted] = useState<"approved" | "rejected">("approved");
  const dialog = useRef<HTMLDialogElement>(null);
  const { shown, source, sought } = filters;
  const nameOf = new Map(scope.companies.map(({ id, name }) => [id, name]));

  const listed = invoices.filter((one) => isShown(one, shown) && (!source || one.source === source) && (!sought.trim() || isFound(sought, one.partner, one.number, format.money(one.gross, one.currency))));
  const alone = shown === "" || shown === "attention" ? cases.flatMap(({ finding }) => (finding && !source && (!sought.trim() || isFound(sought, finding.partner)) ? [finding] : [])) : [];
  const closed = shown === "" && !source && !sought.trim() ? findings.filter((one) => one.closed) : [];
  const clean = listed.filter(isClean);
  const chosen = marked ? listed.filter(({ id, state }) => marked.has(id) && state === "to_check").map(({ id }) => id) : [];
  const mark = (id: string, on: boolean) => setMarked(new Set(on ? [...marked!, id] : [...marked!].filter((one) => one !== id)));
  const sums = sumsOf(listed);
  const outside = listed.some(({ state, outOfScope }) => state === "rejected" || outOfScope.length);
  const isFiltered = shown !== "" || !!source || !!sought.trim();

  const count = (of: Shown) => invoices.filter((one) => isShown(one, of)).length;
  const unsure = count("unsure");
  const attention = findings.filter((one) => !one.closed).length;
  const chips: [Shown, string][] = [
    ["", say("Wszystkie", "All")],
    ["attention", `${say("Uwagi", "Findings")}: ${attention}`],
    ...(unsure || shown === "unsure" ? [["unsure", `${say("Do uzupełnienia", "To fill in")}: ${unsure}`] as [Shown, string]] : []),
    ["to_check", stateName(say).to_check],
    ["approved", say("Zatwierdzone", "Approved")],
    ["rejected", say("Odrzucone", "Rejected")],
  ];
  const settle = async () => {
    const done = await acts.decide(chosen, wanted);
    dialog.current?.close();
    if (done) setMarked(null);
  };
  const ask = (state: typeof wanted) => { setWanted(state); dialog.current?.showModal(); };

  return (
    <section className="l on-desk" aria-label={say("Lista faktur", "List of invoices")} aria-busy={loading}>
      <div className="find">
        <Scope {...scope} />
        <div className="narrowing">
          <div className="chips" role="group" aria-label={say("Stan", "State")}>
            {chips.map(([value, text]) => <button key={value} type="button" aria-pressed={shown === value} onClick={() => onFilter({ shown: value })}>{text}</button>)}
          </div>
          <Menu label={say("Więcej", "More")}>
            {clean.length > 0 && <button type="button" onClick={() => setMarked(new Set(clean.map(({ id }) => id)))}>{say("Zaznacz do zatwierdzenia", "Mark all to approve")}: {clean.length}</button>}
            {listed.some(({ state }) => state === "to_check") && !marked && <button type="button" onClick={() => setMarked(new Set())}>{say("Zaznaczaj na liście", "Mark on the list")}</button>}
            {SOURCES.map((one) => <button key={one} type="button" aria-pressed={source === one} onClick={() => onFilter({ source: source === one ? null : one })}>{source === one ? `${say("Pokaż każde źródło, nie tylko", "Show every source, not only")} ${sourceName(say)[one]}` : `${say("Tylko źródło", "Only the source")}: ${sourceName(say)[one]}`}</button>)}
            <a className="as-button" href={csv} download>{say("Pobierz CSV zatwierdzonych", "Download CSV of approved ones")}</a>
            <button type="button" onClick={onRestore}>{say("Przywróć dane przykładowe…", "Restore the demo data…")}</button>
          </Menu>
        </div>
        <input type="search" value={sought} aria-label={say("Szukaj faktury", "Search for an invoice")} placeholder={say("Szukaj: kontrahent, numer, kwota", "Search: partner, number, amount")} onChange={({ target }) => onFilter({ sought: target.value })} />
        {source && <p className="row"><span className="tag">{say("Źródło", "Source")}: {sourceName(say)[source]}</span><button type="button" className="txt" onClick={() => onFilter({ source: null })}>{say("Pokaż każde", "Show all")}</button></p>}
      </div>

      <div className="scroll">
        {cases.length > 0 && !isFiltered && !marked && <button type="button" className="main begin" onClick={onQueue}>{say("Zacznij po kolei, sprawy", "Go one by one, matters")}: {cases.length}</button>}
        <ul aria-label={say("Faktury", "Invoices")}>
          {alone.map((one) => (
            <li key={one.id}>
              <button type="button" id={`finding-${one.id}`} className="it" aria-current={one.id === opened || undefined} onClick={() => onFinding(one.id)}>
                <span><b lang="pl">{one.partner}</b><small>{findingLine(say, language, one)}{!scope.company && <> · <span lang="pl">{nameOf.get(one.companyId)}</span></>}</small></span>
                <span className="tags"><span className="tag warn">{findingTitle(say, one.kind)}</span></span>
              </button>
            </li>
          ))}
          {listed.map((one) => (
            <li key={one.id} className={marked ? "marking" : undefined}>
              {marked && (one.state === "to_check" ? <input type="checkbox" aria-label={`${say("Zaznacz", "Mark")} ${numberName(say, one)}, ${sourceName(say)[one.source]}`} checked={marked.has(one.id)} onChange={({ target }) => mark(one.id, target.checked)} /> : <span className="no-box" />)}
              <button type="button" id={`invoice-${one.id}`} className="it" aria-current={one.id === opened || undefined} onClick={() => acts.open(one.id)}>
                <span><b lang="pl">{one.partner || say("Nie odczytano nazwy", "The name was not read")}</b><small>{numberName(say, one)}, {one.unsure.includes("issuedOn") ? say("bez daty", "no date") : format.day(one.issuedOn)}{!scope.company && <> · <span lang="pl">{nameOf.get(one.companyId)}</span></>}</small></span>
                <span className="amount"><b className="num">{one.unsure.includes("gross") || one.unsure.includes("currency") ? "?" : format.money(one.gross, one.currency)}</b><small>{one.direction === "sales" ? say("Sprzedaż", "Sales") : say("Koszt", "Cost")}</small></span>
                <Tags invoice={one} />
              </button>
            </li>
          ))}
        </ul>
        {!listed.length && !alone.length && (
          <div className="none">
            {isFiltered
              ? <><p>{say("Żadna faktura nie pasuje do tych filtrów.", "No invoice fits these filters.")}</p><button type="button" onClick={() => onFilter({ shown: "", source: null, sought: "" })}>{say("Wyczyść filtry", "Clear filters")}</button></>
              : <><p>{say("Nie ma tu jeszcze faktur.", "There are no invoices here yet.")}</p><button type="button" className="main" onClick={onAdd}>{say("Dodaj faktury", "Add invoices")}</button></>}
          </div>
        )}
        {closed.length > 0 && (
          <details className="more">
            <summary>{say("Uwagi zamknięte jako w porządku", "Findings closed as fine")}: {closed.length}</summary>
            <ul>{closed.map((one) => <li key={one.id}><button type="button" className="txt" onClick={() => (one.invoices[0] ? acts.open(one.invoices[0], one.kind) : onFinding(one.id))}><span lang="pl">{one.partner}</span>: {findingLine(say, language, one)}</button></li>)}</ul>
          </details>
        )}
      </div>

      {marked ? (
        <div className="foot" role="group" aria-label={say("Decyzje o fakturach", "Decisions about invoices")}>
          <div className="row">
            <span>{say("Zaznaczone", "Marked")}: <b data-testid="marked">{chosen.length}</b></span>
            <button type="button" className="main" disabled={!chosen.length || acts.busy} onClick={() => ask("approved")}>{say("Zatwierdź", "Approve")}</button>
            <button type="button" className="no" disabled={!chosen.length || acts.busy} onClick={() => ask("rejected")}>{say("Odrzuć", "Reject")}</button>
            <button type="button" onClick={() => setMarked(null)}>{say("Zakończ zaznaczanie", "Stop marking")}</button>
          </div>
        </div>
      ) : (
        <div className="foot">
          <div className="figs">
            {(["sales", "cost"] as const).map((direction) => (
              <div key={direction} data-testid={`sum-${direction}`}>
                <small>{direction === "sales" ? say("Sprzedaż brutto", "Sales, gross") : say("Koszty brutto", "Costs, gross")}</small>
                <b className="num">{format.money(sums[direction].gross)}</b>
                <small><span className="num">{say("netto", "net")} {format.money(sums[direction].net)}</span>, <span className="num">VAT {format.money(sums[direction].vat)}</span></small>
              </div>
            ))}
          </div>
          <WaitingNote beside="list" waiting={waiting} undated={undated} />
          <p className="q">{say("Faktury na liście", "Invoices on the list")}: <span data-testid="count">{listed.length}</span>.{outside && <span className="outside"> {say("Odrzucone i poza zakresem nie wchodzą do sum.", "Rejected ones and those out of scope are not in the sums.")}</span>}</p>
        </div>
      )}
      <ConfirmDialog dialog={dialog} title={wanted === "approved" ? say("Zatwierdzić faktury?", "Approve the invoices?") : say("Odrzucić faktury?", "Reject the invoices?")} verb={`${wanted === "approved" ? say("Zatwierdź", "Approve") : say("Odrzuć", "Reject")}: ${chosen.length}`} tone={wanted === "approved" ? "main" : "no"} busy={acts.busy} error={acts.error} onYes={() => void settle()}>
        <p>{say("Liczba faktur", "Invoices")}: <b>{chosen.length}</b>. {say("Decyzję możesz potem cofnąć.", "You can take the decision back later.")}</p>
      </ConfirmDialog>
    </section>
  );
}
