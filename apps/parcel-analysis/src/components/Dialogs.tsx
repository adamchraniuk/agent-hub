import { useSay } from "language/react";
import { type ReactNode, useEffect, useRef } from "react";
import { Icon } from "ui/react";

export function Replace({ edited, onReplace, onClose }: { edited: boolean; onReplace: () => void; onClose: () => void }) {
  const say = useSay();
  const box = useRef<HTMLDialogElement>(null);
  useEffect(() => { if (!box.current?.open) box.current?.showModal(); }, []);
  const title = say("Zastąpić obecne warianty?", "Replace the present variants?");
  return (
    <dialog ref={box} className="ask-dialog" aria-label={title} onClose={onClose}>
      <h2>{title}</h2>
      <p>{edited ? say("Są w nich Twoje ręczne zmiany. Znikną razem z wariantami i nie da się tego cofnąć.", "They hold changes that you made by hand. These go with the variants, and this cannot be undone.") : say("Obecne warianty znikną i nie da się tego cofnąć.", "The present variants will be gone, and this cannot be undone.")} {say("Jeśli chcesz je zachować, najpierw je wyeksportuj.", "To keep them, export them first.")}</p>
      <div className="row">
        <button type="button" autoFocus onClick={() => box.current?.close()}>{say("Zostaw obecne", "Keep the present ones")}</button>
        <button type="button" className="main" onClick={() => { box.current?.close(); onReplace(); }}>{say("Zastąp", "Replace")}</button>
      </div>
    </dialog>
  );
}

export function MapDialog({ onClose, children }: { onClose: () => void; children: ReactNode }) {
  const say = useSay();
  const box = useRef<HTMLDialogElement>(null);
  useEffect(() => { if (!box.current?.open) box.current?.showModal(); }, []);
  const title = say("Inna działka", "Another plot");
  return (
    <dialog ref={box} className="map-dialog" aria-label={title} onClose={onClose}>
      <header><h2>{title}</h2><button type="button" className="s shut" aria-label={say("Zamknij", "Close")} onClick={() => box.current?.close()}><Icon name="close" /></button></header>
      {children}
    </dialog>
  );
}
