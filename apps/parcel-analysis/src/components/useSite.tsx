import { useSay } from "language/react";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { plotNumbers } from "@/lib/parcelId";
import type { SiteAnswer } from "./useProject";

interface Work {
  checkSite: (plots: string[]) => Promise<SiteAnswer | null>;
  changeSite: (plots: string[]) => Promise<boolean>;
}
type Asked = SiteAnswer & { first: boolean; go: () => void };

/** Makes sites. Asks first when the change touches something that the person made. */
export function useSite({ checkSite, changeSite }: Work): { change: (plots: string[], first: boolean, then: () => void, replacing?: boolean) => Promise<void>; dialog: ReactNode } {
  const [asked, setAsked] = useState<Asked | null>(null);
  const change = async (plots: string[], first: boolean, then: () => void, replacing = false) => {
    const found = await checkSite(plots);
    if (!found) return;
    if ("between" in found) return setAsked({ ...found, first, go: () => void change([...plots, found.between], false, then, replacing) });
    const go = () => void changeSite(plots).then((done) => { if (done) then(); });
    if (first || found.outside.length || found.zone || (replacing && found.gone.length)) setAsked({ ...found, gone: replacing ? found.gone : [], first, go });
    else go();
  };
  return { change, dialog: asked && <Confirm asked={asked} onClose={() => setAsked(null)} onChange={asked.go} /> };
}

function Confirm({ asked, onChange, onClose }: { asked: Asked; onChange: () => void; onClose: () => void }) {
  const say = useSay();
  const box = useRef<HTMLDialogElement>(null);
  useEffect(() => { if (!box.current?.open) box.current?.showModal(); }, []);
  const { first } = asked;
  const between = "between" in asked && plotNumbers([asked.between])[0];
  const { outside, zone, gone } = "between" in asked ? { outside: [], zone: null, gone: [] } : asked;
  const title = between ? say(`Dodać też działkę ${between}?`, `Add plot ${between} too?`) : first ? say("Połączyć działki w jeden teren?", "Join the plots into one site?") : say("Zmienić działki terenu?", "Change the plots of the site?");
  return (
    <dialog ref={box} className="ask-dialog" aria-label={title} onClose={onClose}>
      <h2>{title}</h2>
      {"between" in asked && <p>{asked.message}</p>}
      {(first || between) && <p>{say("Liczę te działki jako jeden teren inwestycji. Nie sprawdzam, czyje są.", "These plots will count as one building site. Who owns them is not checked.")}</p>}
      {gone.length > 0 && <p>{say(`Ten projekt jest już terenem kilku działek. Odejdą z niego: ${plotNumbers(gone).join(", ")}.`, `This project is already a site of several plots. These will leave it: ${plotNumbers(gone).join(", ")}.`)}</p>}
      {outside.length > 0 && <p>{say(`Poza terenem znajdą się: ${outside.join(", ")}. Zostaną na swoich miejscach, oznaczone jako błąd. Nic nie zniknie.`, `These will be outside the site: ${outside.join(", ")}. They stay in their places, marked as wrong. Nothing is removed.`)}</p>}
      {zone && <p>{say(`Główne przeznaczenie zmieni się: ${zone.before} → ${zone.after}. Parametry planu trzeba będzie sprawdzić i zatwierdzić ponownie.`, `The main zoning will change: ${zone.before} → ${zone.after}. The parameters of the plan will have to be checked and confirmed again.`)}</p>}
      <div className="row">
        <button type="button" onClick={() => box.current?.close()}>{say("Anuluj", "Cancel")}</button>
        <button type="button" className="main" autoFocus onClick={() => { box.current?.close(); onChange(); }}>{between ? say("Dodaj", "Add") : first ? say("Połącz", "Join") : say("Zmień", "Change")}</button>
      </div>
    </dialog>
  );
}
