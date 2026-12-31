import { useSay } from "language/react";
import { type ReactNode, useEffect, useRef, useState } from "react";
import type { SiteChange } from "@/lib/server/service";

interface Work {
  checkSite: (plots: string[]) => Promise<SiteChange | null>;
  changeSite: (plots: string[]) => Promise<boolean>;
}
type Asked = SiteChange & { first: boolean; go: () => void };

/** Makes sites. Asks first when the change touches something that the person made. */
export function useSite({ checkSite, changeSite }: Work): { change: (plots: string[], first: boolean, then: () => void) => Promise<void>; dialog: ReactNode } {
  const [asked, setAsked] = useState<Asked | null>(null);
  const change = async (plots: string[], first: boolean, then: () => void) => {
    const found = await checkSite(plots);
    if (!found) return;
    const go = () => void changeSite(plots).then((done) => { if (done) then(); });
    if (first || found.outside.length || found.zone) setAsked({ ...found, first, go });
    else go();
  };
  return { change, dialog: asked && <Confirm asked={asked} onClose={() => setAsked(null)} onChange={asked.go} /> };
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
