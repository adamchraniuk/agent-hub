import { useLanguage, useSay } from "language/react";
import { type Category, type InvoiceSummary, STOPS_APPROVAL } from "../../../shared/types";
import { isCounted } from "../../../shared/counted";
import { useActs } from "./acts";
import { Bars } from "./Bars";
import type { Case } from "../../../shared/cases";
import { caseLine, caseName } from "./caseWords";
import { casesName, categoryName } from "./words";

const MAX_ROWS = 8;

/** Beside the list as long as no Invoice is open: what is left in the month. */
export function Start({ title, cases, invoices, onFinding, onQueue, onReport }: { title: string; cases: Case[]; invoices: InvoiceSummary[]; onFinding: (id: string) => void; onQueue: () => void; onReport: () => void }) {
  const say = useSay();
  const language = useLanguage();
  const acts = useActs();
  const costs = new Map<Category, number>();
  for (const one of invoices) if (one.category && isCounted(one)) costs.set(one.category, (costs.get(one.category) ?? 0) + one.gross);
  return (
    <section className="paper on-desk" aria-label={say("Co zostało", "What is left")}>
      <div className="pad">
        <div><h2>{cases.length ? `${say("Do załatwienia", "To settle")}: ${casesName(say, cases.length)}` : say("Wszystko jest sprawdzone", "Everything is checked")}</h2><p className="q">{title}</p></div>
        {cases.length > 0 && (
          <ol className="todo">
            {cases.slice(0, MAX_ROWS).map((one) => (
              <li key={one.key}><button type="button" onClick={() => (one.invoice ? acts.open(one.invoice.id, one.open.find(({ kind }) => STOPS_APPROVAL.includes(kind))?.kind) : onFinding(one.key))}><b lang="pl">{caseName(say, one)}</b><span>{caseLine(say, language, one)}</span></button></li>
            ))}
          </ol>
        )}
        {cases.length > MAX_ROWS && <p className="q">{say("I jeszcze", "And")} {casesName(say, cases.length - MAX_ROWS)}{say("", " more")}.</p>}
        <div className="row">
          {cases.length > 0 && <button type="button" className="main" onClick={onQueue}>{say("Zacznij po kolei", "Go one by one")}</button>}
          <button type="button" className={cases.length ? undefined : "main"} onClick={onReport}>{say("Raport miesiąca", "Month report")}</button>
        </div>
        {costs.size > 0 && <section><h3>{say("Koszty brutto według kategorii", "Gross costs by category")}</h3><Bars rows={[...costs].map(([category, amount]) => ({ name: categoryName(say)[category], amount }))} /></section>}
      </div>
    </section>
  );
}
