import { localeOf, type Say, spoken } from "language";
import { useSay } from "language/react";
import type { UsageReport as Report, UsageSum } from "model-usage";
import { useState } from "react";
import { agentNames } from "@/lib/contract";
import { Records } from "./Records";

const number = (value: number) => value.toLocaleString(localeOf(spoken()));
/** Single calls cost parts of a cent, which two decimals would show as nothing. */
const LEAST = 0.0001;
export function dollars(value: number): string {
  const shown = (amount: number, digits: number) => amount.toLocaleString(localeOf(spoken()), { style: "currency", currency: "USD", minimumFractionDigits: 2, maximumFractionDigits: digits });
  return value > 0 && value < LEAST ? `< ${shown(LEAST, 4)}` : shown(value, value < 1 ? 4 : 2);
}

/** What is known of the cost. A sum with no known price in it is not a zero. */
export function apiCost({ apiUsd, unpriced, cutOff }: Pick<UsageSum, "apiUsd" | "unpriced" | "cutOff">, say: Say): string {
  if (!apiUsd) return unpriced ? say("nieznany", "unknown") : dollars(0);
  return unpriced || cutOff ? say(`co najmniej ${dollars(apiUsd)}`, `at least ${dollars(apiUsd)}`) : dollars(apiUsd);
}

type Split = keyof Report["by"];

export function UsageReport({ report: { total, evalCalls, by }, me, evals, onEvals, waits }: { report: Report; me: string; evals: boolean; onEvals: (show: boolean) => void; waits: boolean }) {
  const say = useSay();
  const names = agentNames(say);
  const app = (key: string) => (key in names ? names[key as keyof typeof names] : key);
  const purposes: Record<string, string> = {
    router: say("wybór agenta", "choice of the agent"), answer: say("ułożenie odpowiedzi", "writing the answer"), command: say("zrozumienie wiadomości", "understanding a message"), place: say("szukanie miejsca", "finding a place"),
    file: say("odczyt działki z pliku", "reading a plot from a file"), drawing: say("odczyt rysunku planu", "reading a plan's drawing"), zoning: say("odczyt uchwały", "reading a resolution"), skill: say("rodzaj projektu", "kind of project"), layout: say("układanie wariantów", "laying out variants"),
    revise: say("poprawki wariantu", "changes of a variant"), plants: say("nazwy roślin", "names of plants"), picture: say("obraz ogrodu", "picture of a garden"),
    question: say("zrozumienie pytania", "understanding a question"), letter: say("szkic wiadomości", "draft of a message"), contents: say("odpowiedź z dokumentów", "answer from the documents"), document: say("odczyt dokumentu", "reading a document"),
    needs: say("odczyt potrzeb", "reading the needs"), build: say("dobór części", "choosing the parts"), translate: say("tłumaczenie", "translation"), correct: say("korekta", "correction"),
    cartridge: say("kody tonera", "codes of a cartridge"), judge: say("ocena rozmów", "judging conversations"), rules: say("propozycje reguł", "suggesting rules"), scenario: say("scenariusze", "scenarios"),
  };
  const sources: Record<string, string> = { web: say("czat huba", "the hub's chat"), mcp: "MCP", page: say("strona agenta", "the agent's page"), extension: say("rozszerzenie Chrome", "Chrome extension"), eval: say("testy modeli", "tests of models"), internal: say("praca w tle", "background work") };
  const purpose = (key: string) => {
    const [of, what] = key.split(":") as [string, string];
    return `${app(of)}: ${purposes[what] ?? (what || say("inne", "other"))}`;
  };
  const person = (key: string) => (key === me ? say("Ty", "You") : key ? key.slice(0, 12) : say("nikt konkretny", "nobody in particular"));

  const splits: Record<Split, [name: string, nameOf: (key: string) => string]> = {
    app: ["Agent", app], model: ["Model", (key) => key], purpose: [say("Do czego", "What for"), purpose],
    source: [say("Skąd", "Where from"), (key) => sources[key] ?? key], person: [say("Konto", "Account"), person], day: [say("Dzień", "Day"), (key) => key],
  };
  const [split, setSplit] = useState<Split>("app");
  const [title, nameOf] = splits[split];

  return (
    <section aria-label={say("Tokeny i koszt", "Tokens and cost")} className={waits ? "waits" : undefined}>
      <h2>{say("Tokeny i koszt", "Tokens and cost")}</h2>
      {evalCalls > 0 && <label className="switch"><input type="checkbox" checked={evals} onChange={(e) => onEvals(e.target.checked)} />{say(`Licz też testy modeli (wywołania: ${number(evalCalls)})`, `Count tests of models too (calls: ${number(evalCalls)})`)}</label>}
      {total.calls === 0 ? <p className="quiet">{say("W tym okresie nie było wywołań modelu.", "There were no model calls in this period.")}</p> : <>
        <div className="splits" role="group" aria-label={say("Podział kosztu", "The cost by")}>
          {(Object.keys(splits) as Split[]).map((key) => <button key={key} type="button" aria-pressed={key === split} onClick={() => setSplit(key)}>{splits[key][0]}</button>)}
        </div>
        <Records label={say("Koszt", "Cost")} rows={by[split]} keyOf={(r) => r.key} columns={[
          { name: title, cell: (r) => <span className={split === "day" ? "date" : undefined}>{nameOf(r.key)}</span> },
          { name: say("Koszt API", "API cost"), number: true, cell: (r) => apiCost(r, say) },
          { name: say("Wartość z abonamentu", "Worth, on the subscription"), number: true, cell: (r) => dollars(r.subscriptionUsd) },
          { name: say("Wywołania", "Calls"), number: true, narrow: "more", cell: (r) => number(r.calls) },
          { name: say("Wejście", "Input"), number: true, narrow: "more", cell: (r) => number(r.input) },
          { name: say("Z pamięci podr.", "From cache"), number: true, narrow: "more", cell: (r) => number(r.cacheRead) },
          { name: say("Do pamięci podr.", "To cache"), number: true, narrow: "more", cell: (r) => number(r.cacheWrite) },
          { name: say("Wyjście", "Output"), number: true, narrow: "more", cell: (r) => number(r.output) },
        ]} />
        {(total.failed > 0 || total.cutOff > 0) && <p>{say(`Wywołania nieudane: ${number(total.failed)}, przerwane: ${number(total.cutOff)}.`, `Calls that failed: ${number(total.failed)}, cut off: ${number(total.cutOff)}.`)}</p>}
        <p className="hint">{say("Koszt API to szacunek według cennika dostawcy z dnia wywołania. Wartość z abonamentu pokazuje, ile ta sama praca kosztowałaby przez klucz API; nikt jej nie płaci. Dostawca nie podaje tokenów przerwanych wywołań, więc są liczone jako zero.", "The API cost is an estimate from the provider's prices on the day of the call. The worth on the subscription is what the same work would cost with an API key; nobody pays it. The provider does not tell the tokens of calls that were cut off, so they count as zero.")}</p>
      </>}
      <p className="hint">{say("Liczą się hub i wszyscy agenci, także praca poza czatem. Sędzia Jev w hurtowni to osobna usługa i nie jest liczony.", "The hub and all agents count, also their work outside the chat. The wholesaler's judge Jev is a service of its own and is not counted.")}</p>
    </section>
  );
}
