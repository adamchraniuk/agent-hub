import { localeOf, spoken } from "language";
import { useSay } from "language/react";
import type { UsageReport as Report, UsageSum } from "model-usage";
import { agentNames } from "@/lib/contract";

const number = (value: number) => value.toLocaleString(localeOf(spoken()));
/** Single calls cost parts of a cent, which two decimals would show as nothing. */
const LEAST = 0.0001;
export function dollars(value: number): string {
  const shown = (amount: number, digits: number) => amount.toLocaleString(localeOf(spoken()), { style: "currency", currency: "USD", minimumFractionDigits: 2, maximumFractionDigits: digits });
  return value > 0 && value < LEAST ? `< ${shown(LEAST, 4)}` : shown(value, value < 1 ? 4 : 2);
}

export function UsageReport({ report: { total, evalCalls, by }, me, evals, onEvals }: { report: Report; me: string; evals: boolean; onEvals: (show: boolean) => void }) {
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

  const table = (title: string, rows: UsageSum[], name: (key: string) => string) => (
    <div className="scroll"><table>
      <thead><tr><th>{title}</th><th className="number">{say("Wywołania", "Calls")}</th><th className="number">{say("Wejście", "Input")}</th><th className="number">{say("Z pamięci podr.", "From cache")}</th><th className="number">{say("Do pamięci podr.", "To cache")}</th><th className="number">{say("Wyjście", "Output")}</th><th className="number">{say("Koszt API", "API cost")}</th><th className="number">{say("Wartość z abonamentu", "Worth, on the subscription")}</th></tr></thead>
      <tbody>{rows.map((r) => <tr key={r.key}><td>{name(r.key)}</td><td className="number">{number(r.calls)}</td><td className="number">{number(r.input)}</td><td className="number">{number(r.cacheRead)}</td><td className="number">{number(r.cacheWrite)}</td><td className="number">{number(r.output)}</td><td className="number">{dollars(r.apiUsd)}{r.unpriced > 0 && " + ?"}</td><td className="number">{dollars(r.subscriptionUsd)}</td></tr>)}</tbody>
    </table></div>
  );

  return (
    <section className="panel" aria-label={say("Tokeny i koszt", "Tokens and cost")}>
      <h2>{say("Tokeny i koszt", "Tokens and cost")}</h2>
      <p className="note">{say("Liczą się hub i wszyscy agenci, także praca poza czatem. Sędzia Jev w hurtowni to osobna usługa i nie jest liczony.", "The hub and all agents count, also their work outside the chat. The wholesaler's judge Jev is a service of its own and is not counted.")}</p>
      {evalCalls > 0 && <p><label className="switch"><input type="checkbox" checked={evals} onChange={(e) => onEvals(e.target.checked)} />{say(`Licz też testy modeli (wywołania: ${number(evalCalls)})`, `Count tests of models too (calls: ${number(evalCalls)})`)}</label></p>}
      {total.calls === 0 ? <p className="quiet">{say("W tym okresie nie było wywołań modelu.", "There were no model calls in this period.")}</p> : <>
        {total.unpriced > 0 && <p className="problem">{say(`Wywołania bez znanej ceny: ${number(total.unpriced)}. Nie ma ich w kosztach.`, `Calls without a known price: ${number(total.unpriced)}. The costs leave them out.`)}</p>}
        <dl className="facts">
          <dt>{say("Koszt API", "API cost")}</dt><dd>{dollars(total.apiUsd)}</dd>
          <dt>{say("Wartość z abonamentu", "Worth, on the subscription")}</dt><dd>{dollars(total.subscriptionUsd)}</dd>
          <dt>{say("Wywołania modelu", "Model calls")}</dt><dd>{number(total.calls)}{total.failed > 0 && say(`, nieudane: ${number(total.failed)}`, `, failed: ${number(total.failed)}`)}{total.cutOff > 0 && say(`, przerwane: ${number(total.cutOff)}`, `, cut off: ${number(total.cutOff)}`)}</dd>
        </dl>
        <p className="hint">{say("Koszt API to szacunek według cennika dostawcy z dnia wywołania. Wartość z abonamentu pokazuje, ile ta sama praca kosztowałaby przez klucz API; nikt jej nie płaci. Dostawca nie podaje tokenów przerwanych wywołań, więc są liczone jako zero.", "The API cost is an estimate from the provider's prices on the day of the call. The worth on the subscription is what the same work would cost with an API key; nobody pays it. The provider does not tell the tokens of calls that were cut off, so they count as zero.")}</p>
        {table("Model", by.model, (key) => key)}
        {table("Agent", by.app, app)}
        {table(say("Do czego", "What for"), by.purpose, purpose)}
        {table(say("Skąd", "Where from"), by.source, (key) => sources[key] ?? key)}
        {table(say("Konto", "Account"), by.person, person)}
        {table(say("Dzień", "Day"), by.day, (key) => key)}
      </>}
    </section>
  );
}
