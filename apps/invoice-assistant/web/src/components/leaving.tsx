import { useSay } from "language/react";
import { useEffect, useRef, useSyncExternalStore } from "react";
import { isLostInPage } from "ui/browser";

let waiting: (() => void) | null = null;
const listeners = new Set<() => void>();
const set = (next: typeof waiting) => { waiting = next; for (const listener of listeners) listener(); };
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };

/** Goes on at once, or after the person agrees to lose what they typed. The browser shows no `confirm` in a frame of another address, so the question is our own. */
export const leave = (then: () => void) => (isLostInPage() ? set(then) : then());

export function LeaveDialog() {
  const say = useSay();
  const dialog = useRef<HTMLDialogElement>(null);
  const then = useSyncExternalStore(subscribe, () => waiting, () => null);
  useEffect(() => { if (then) dialog.current?.showModal(); }, [then]);
  return (
    <dialog ref={dialog} aria-labelledby="leave-title" onClose={() => dialog.current?.open || set(null)}>
      <h2 id="leave-title">{say("Porzucić niezapisany tekst?", "Drop the unsaved text?")}</h2>
      <p>{say("To, co wpiszesz w formularzu, zostaje dopiero po zapisaniu.", "What you type in a form stays only after you save it.")}</p>
      <div className="row">
        <button type="button" className="main" onClick={() => dialog.current?.close()}>{say("Wróć do formularza", "Back to the form")}</button>
        <button type="button" className="no" onClick={() => { const go = then; dialog.current?.close(); go?.(); }}>{say("Porzuć", "Drop it")}</button>
      </div>
    </dialog>
  );
}
