import { useSay } from "language/react";
import { useEffect, useRef, useState } from "react";
import type { SiteChange } from "@/lib/server/service";
import { MAX_PLOTS, plotNumbers } from "@/lib/site";
import type { ParcelCard } from "@/lib/types";
import { num } from "./api";

interface Props {
  card: ParcelCard;
  /** Somebody or something works on the project. */
  locked: boolean;
  working: boolean;
  onCheck: (plots: string[]) => Promise<SiteChange | null>;
  onChange: (plots: string[]) => Promise<void>;
}
type Asked = SiteChange & { plots: string[]; first: boolean };

/** The plots that the person counts as one site, and the ones beside it that can join. */
export function SitePlots({ card, locked, working, onCheck, onChange }: Props) {
  const say = useSay();
  const [asked, setAsked] = useState<Asked | null>(null);
  const ids = card.plots.map((p) => p.id);
  const numbers = plotNumbers([...ids, ...card.around.map((p) => p.id)]);
  const full = ids.length >= MAX_PLOTS;
  const change = async (plots: string[]) => {
    const found = await onCheck(plots);
    if (!found) return;
    const first = ids.length === 1;
    if (first || found.outside.length || found.zone) setAsked({ ...found, plots, first });
    else await onChange(plots);
  };
  return (
    <section data-testid="site-plots">
      <h3>{say("Działki terenu", "Plots of the site")}</h3>
      {ids.length > 1 && <p className="fine">{say("Liczę je jako jeden teren inwestycji. Nie sprawdzam, czyje są.", "They count as one building site. Who owns them is not checked.")}</p>}
      <ul className="plots">
        {card.plots.map((p, i) => (
          <li key={p.id}>
            <div>
              <strong>{numbers[i]}</strong> {num(p.registeredArea ?? p.area, 0)} m²{p.landUse.length > 0 && `, ${p.landUse.map((u) => u.code).join(", ")}`}
              <small>{p.plan ? `${say("plan", "plan")} ${p.plan}, ${say("strefa", "zone")} ${p.zone || "?"}` : say("bez planu miejscowego", "no local plan")}{p.generalZone && `, ${say("plan ogólny", "general plan")} ${p.generalZone}`}</small>
            </div>
            {ids.length > 1 && (i ? <button type="button" className="s" disabled={locked} onClick={() => void change(ids.filter((id) => id !== p.id))}>{say("Odłącz", "Take out")}<span className="vh"> {numbers[i]}</span></button>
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
                <button type="button" className="s" disabled={locked || full} onClick={() => void change([...ids, p.id])}>{say("Dodaj", "Add")}<span className="vh"> {number}</span></button>
              </li>
            );
          })}
        </ul>
      </details>
      {working && <p role="status">{say("Sprawdzam działki. Pobranie nowej chwilę trwa.", "Checking the plots. Loading a new one takes a while.")}</p>}
      {asked && <Confirm asked={asked} onClose={() => setAsked(null)} onChange={() => void onChange(asked.plots)} />}
    </section>
  );
}

function Confirm({ asked: { first, outside, zone }, onChange, onClose }: { asked: Asked; onChange: () => void; onClose: () => void }) {
  const say = useSay();
  const box = useRef<HTMLDialogElement>(null);
  useEffect(() => { if (!box.current?.open) box.current?.showModal(); }, []);
  const title = first ? say("Połączyć działki w jeden teren?", "Join the plots into one site?") : say("Zmienić działki terenu?", "Change the plots of the site?");
  return (
    <dialog ref={box} className="ask-dialog" aria-label={title} onClose={onClose}>
      <h2>{title}</h2>
      {first && <p>{say("Liczę te działki jako jeden teren inwestycji. Nie sprawdzam, czyje są.", "These plots will count as one building site. Who owns them is not checked.")}</p>}
      {outside.length > 0 && <p>{say(`Poza terenem znajdą się: ${outside.join(", ")}. Zostaną na swoich miejscach, oznaczone jako błąd. Nic nie zniknie.`, `These will be outside the site: ${outside.join(", ")}. They stay in their places, marked as wrong. Nothing is removed.`)}</p>}
      {zone && <p>{say(`Główne przeznaczenie zmieni się: ${zone.before} → ${zone.after}. Parametry planu trzeba będzie sprawdzić i zatwierdzić ponownie.`, `The main zoning will change: ${zone.before} → ${zone.after}. The parameters of the plan will have to be checked and confirmed again.`)}</p>}
      <div className="row">
        <button type="button" onClick={() => box.current?.close()}>{say("Anuluj", "Cancel")}</button>
        <button type="button" className="main" autoFocus onClick={() => { box.current?.close(); onChange(); }}>{first ? say("Połącz", "Join") : say("Zmień", "Change")}</button>
      </div>
    </dialog>
  );
}
