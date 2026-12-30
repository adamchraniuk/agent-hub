import { useSay } from "language/react";
import { useEffect, useRef, useState } from "react";
import { Icon } from "ui/react";
import type { Told } from "./acts";

const SHOWN_MS = 10_000;

/** Goes away after a moment, but not while the person is at it. What it offers stays on the Invoice too. */
export function Toast({ told, onClose }: { told: Told | null; onClose: () => void }) {
  const say = useSay();
  const [held, setHeld] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    if (!told || told.stays || held) return;
    const timer = setTimeout(() => close.current(), SHOWN_MS);
    return () => clearTimeout(timer);
  }, [told, held]);
  useEffect(() => { if (!told) setHeld(false); }, [told]);
  const leave = () => { if (!box.current?.contains(document.activeElement)) setHeld(false); };
  return (
    <div ref={box} className="toast" onPointerEnter={() => setHeld(true)} onPointerLeave={leave} onFocus={() => setHeld(true)} onBlur={() => setHeld(false)}>
      <p role="status">{told?.text}</p>
      {told?.action && <button type="button" onClick={() => { const { run } = told.action!; onClose(); run(); }}>{told.action.label}</button>}
      {told && <button type="button" className="shut" aria-label={say("Zamknij komunikat", "Close the message")} onClick={onClose}><Icon name="close" /></button>}
    </div>
  );
}
