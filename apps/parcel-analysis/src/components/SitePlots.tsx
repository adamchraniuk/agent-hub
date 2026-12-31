import { useSay } from "language/react";
import { plotNumbers } from "@/lib/parcelId";
import { MAX_PLOTS, plotZones } from "@/lib/site";
import type { ParcelCard } from "@/lib/types";
import { num } from "./api";

interface Props {
  card: ParcelCard;
  /** Somebody or something works on the project. */
  locked: boolean;
  working: boolean;
  onChange: (plots: string[]) => void;
  onMap: () => void;
  /** Other sites of this person that have this plot. */
  within: string[][];
  onOpen: (id: string) => void;
}

/** The plots that the person counts as one site, and the ones beside it that can join. */
export function SitePlots({ card, within, locked, working, onChange, onMap, onOpen }: Props) {
  const say = useSay();
  const ids = card.plots.map((p) => p.id);
  const numbers = plotNumbers([...ids, ...card.around.map((p) => p.id)]);
  const zones = plotZones(card);
  const full = ids.length >= MAX_PLOTS;
  const shared = card.around.find((p) => p.sharesBuilding && !p.road);
  return (
    <section data-testid="site-plots">
      <h3>{say("Działki terenu", "Plots of the site")}</h3>
      {ids.length > 1 && <p className="fine">{say("Liczę je jako jeden teren inwestycji. Nie sprawdzam, czyje są.", "They count as one building site. Who owns them is not checked.")}</p>}
      {within.map((plots) => <p key={plots[0]} className="note">{say(`Ta działka jest też w Twoim terenie: ${plotNumbers(plots).join(", ")}.`, `This plot is also in your site: ${plotNumbers(plots).join(", ")}.`)} <button type="button" className="s" disabled={locked} onClick={() => onOpen(plots[0]!)}>{say("Otwórz teren", "Open the site")}</button></p>)}
      {shared && !full && <p className="note">{say(`Budynek z ewidencji stoi na tym terenie i na działce ${plotNumbers([shared.id])[0]}. Jeśli też do Ciebie należy, dodaj ją.`, `A building of the register stands on this site and on plot ${plotNumbers([shared.id])[0]}. If it is yours too, add it.`)} <button type="button" className="s" disabled={locked} onClick={() => onChange([...ids, shared.id])}>{say(`Dołącz ${plotNumbers([shared.id])[0]}`, `Join ${plotNumbers([shared.id])[0]}`)}</button></p>}
      <ul className="plots">
        {card.plots.map((p, i) => (
          <li key={p.id}>
            <div>
              <strong>{numbers[i]}</strong> {num(p.registeredArea ?? p.area, 0)} m²{p.landUse.length > 0 && `, ${p.landUse.map((u) => u.code).join(", ")}`}
              <small>{zones[i]}</small>
            </div>
            {ids.length > 1 && (i ? <button type="button" className="s" disabled={locked} onClick={() => onChange(ids.filter((id) => id !== p.id))}>{say("Odłącz", "Take out")}<span className="vh"> {numbers[i]}</span></button>
              : <small title={say("Projekt jest zapisany pod tą działką. Aby ją pominąć, zacznij projekt od innej.", "The project is saved under this plot. To leave it out, start a project from another one.")}>{say("główna", "main")}</small>)}
          </li>
        ))}
      </ul>
      <details className="more" open={ids.length > 1}>
        <summary>{say("Dodaj sąsiednią działkę", "Add a neighbouring plot")}</summary>
        {full && <p>{say(`Teren może mieć najwyżej ${MAX_PLOTS} działek.`, `A site can have at most ${MAX_PLOTS} plots.`)}</p>}
        {!card.around.length && <p>{say("Rejestr nie podał działek, które stykają się z terenem.", "The register gave no plots that touch the site.")}</p>}
        <ul className="plots">
          {card.around.map((p, i) => {
            const number = numbers[ids.length + i];
            return (
              <li key={p.id}>
                <div><strong>{number}</strong>{p.road && ` ${say("droga", "road")}`}<small>{say("wspólna granica", "shared boundary")} {num(p.shared, 0)} m{p.sharesBuilding && `, ${say("ten sam budynek stoi na obu", "the same building stands on both")}`}</small></div>
                <button type="button" className="s" disabled={locked || full} onClick={() => onChange([...ids, p.id])}>{say("Dodaj", "Add")}<span className="vh"> {number}</span></button>
              </li>
            );
          })}
        </ul>
        <button type="button" className="s" disabled={locked} onClick={onMap}>{say("Dodaj z mapy", "Add from the map")}</button>
      </details>
      {working && <p role="status">{say("Sprawdzam działki. Pobranie nowej chwilę trwa.", "Checking the plots. Loading a new one takes a while.")}</p>}
    </section>
  );
}
